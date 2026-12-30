import { withTransaction } from "../../db/_shared/index.js";
import {
  findApprovalTask,
  latestApprovalTask,
  listRfqApprovalTasks,
} from "../../db/approvals/approvalDb.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import {
  cancelQueued,
  enqueueEnquiry,
  listRfqOutbox,
  requeueAction,
} from "../../db/mail/outboxDb.js";
import {
  EMPTY_TERMS,
  insertEnquiryVersion,
  latestVersions,
  listEnquiryVersions,
  setVersionStatus,
  updateDraftVersion,
  type VersionContent,
} from "../../db/rfq/enquiryVersionDb.js";
import { updateRfqStatus } from "../../db/rfq/rfqDb.js";
import {
  deleteEnquiry,
  listEnquiriesForRfq,
  saveEnquiryItems,
} from "../../db/rfq/supplierMatchDb.js";
import { listEscalations } from "../../db/rfq/taskDb.js";
import { findSupplierById } from "../../db/suppliers/supplierDb.js";
import type { ApprovalPayload, ApprovalTask } from "../../types/approvals.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditAction } from "../../types/audit.js";
import type { SupplierEnquiry, SupplierEnquiryItem } from "../../types/rfq.js";
import {
  ENQUIRY_VERSION_STATUSES as VERSION,
  OUTBOX_STATUSES,
  type EnquiryTerms,
  type EnquiryVersion,
  type SourcingView,
} from "../../types/sourcing.js";
import { contentHash } from "../../utils/crypto/contentHash.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { cancelApproval, requestApproval, validApproval } from "../approvals/approvalService.js";
import { buildEnquiryContent } from "../mail/enquiryContent.js";
import { enquiryAttachmentName } from "../mail/enquiryMailService.js";
import { fieldsForRfq } from "../templates/templateService.js";
import { ENQUIRY_STATUSES, RFQ_STATUSES } from "./rfqConstants.js";
import {
  assertInSourcing,
  isBarred,
  loadSourcingFacts,
  lockRfq,
  refreshSourcing,
  shortlistApproval,
  shortlistSubject,
  type SourcingFacts,
} from "./sourcingService.js";
import { enquiryPacks } from "./supplierMatchService.js";

const conflict = (message: string, code: string) =>
  AppError(HTTP_STATUS.CONFLICT, message, { code });

const auditEnquiry = (
  rfqId: number,
  enquiryId: number,
  action: AuditAction,
  actorId: number | null,
  data: Record<string, unknown> = {},
) =>
  recordAudit({
    actorId,
    action,
    entityType: AUDIT_ENTITIES.ENQUIRY,
    entityId: enquiryId,
    rfqId,
    data,
  });

const enquirySubject = (versionId: number) => `enquiry-version:${versionId}`;

/** What this supplier would be sent today, with the given deadline and terms. */
const contentFor = async (
  facts: SourcingFacts,
  enquiry: { id: number; supplierId: number; supplierName: string },
  items: SupplierEnquiryItem[],
  deadline: string | null,
  terms: EnquiryTerms,
): Promise<VersionContent> => {
  const content = buildEnquiryContent(items, facts.lines, await fieldsForRfq(facts.rfq));
  const supplier = await findSupplierById(enquiry.supplierId);
  const sent = {
    toEmail: (supplier?.email ?? "").trim(),
    content,
    deadline,
    terms,
    attachments: content.attachment
      ? [{ name: enquiryAttachmentName(facts.rfq.internalId, enquiry.id) }]
      : [],
  };
  return {
    ...sent,
    contentHash: contentHash({
      ...sent,
      internalId: facts.rfq.internalId,
      supplierName: enquiry.supplierName,
    }),
  };
};

const versionPayload = (
  facts: SourcingFacts,
  enquiry: SupplierEnquiry,
  version: EnquiryVersion,
): ApprovalPayload => ({
  enquiryId: enquiry.id,
  versionId: version.id,
  version: version.version,
  rfqInternalId: facts.rfq.internalId,
  supplierId: enquiry.supplierId,
  supplierName: enquiry.supplierName,
  toEmail: version.toEmail,
  deadline: version.deadline,
  terms: version.terms,
  columns: version.content.columns.map((column) => column.label),
  rows: version.content.rows,
  attachments: version.attachments,
  contentHash: version.contentHash,
});

const loadEnquiries = async (rfqId: number) => {
  const [enquiries, versions] = await Promise.all([
    listEnquiriesForRfq(rfqId),
    listEnquiryVersions(rfqId),
  ]);
  return { enquiries, versions, latest: latestVersions(versions) };
};

/** An email that may already be on its way cannot be changed under it. */
const assertNotSending = async (rfqId: number, enquiryId: number) => {
  const busy = (await listRfqOutbox(rfqId)).some(
    (action) =>
      action.enquiryId === enquiryId &&
      (action.status === OUTBOX_STATUSES.SENDING || action.status === OUTBOX_STATUSES.UNKNOWN),
  );
  if (busy) {
    throw conflict(
      "This enquiry is being sent. Wait until its result is known.",
      "ENQUIRY_SENDING",
    );
  }
};

const submitVersion = async (
  facts: SourcingFacts,
  enquiry: SupplierEnquiry,
  version: EnquiryVersion,
  user: AuthUser,
): Promise<ApprovalTask> => {
  if (!version.toEmail) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      `Add an email address to ${enquiry.supplierName} first.`,
      { code: "SUPPLIER_EMAIL_REQUIRED" },
    );
  }
  if (!version.deadline || Date.parse(version.deadline) <= Date.now()) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      `Set a deadline in the future for ${enquiry.supplierName} first.`,
      { code: "ENQUIRY_DEADLINE_REQUIRED" },
    );
  }
  const lineIds = new Set(enquiry.items.map((item) => item.lineItemId));
  const task = await requestApproval({
    rfqId: facts.rfq.id,
    scope: "ENQUIRY",
    subject: enquirySubject(version.id),
    title: `Enquiry to ${enquiry.supplierName} for ${facts.rfq.internalId}, version ${version.version}`,
    payload: versionPayload(facts, enquiry, version),
    facts: {
      categories: [
        ...new Set([...lineIds].flatMap((lineId) => facts.categories.get(lineId) ?? [])),
      ],
      value: null,
    },
    preparerIds: version.createdBy === null ? [] : [version.createdBy],
    user,
  });
  await setVersionStatus(version.id, VERSION.PENDING_APPROVAL, task.id);
  return task;
};

/**
 * Saves new content. A draft is changed in place. Anything already submitted
 * is locked, so it gets a new version: the old approval ends, and the new
 * version goes back for approval.
 */
const reviseVersion = async (
  facts: SourcingFacts,
  enquiry: SupplierEnquiry,
  latest: EnquiryVersion | undefined,
  content: VersionContent,
  user: AuthUser,
) => {
  if (latest?.contentHash === content.contentHash) {
    const task = latest.approvalTaskId ? await findApprovalTask(latest.approvalTaskId) : undefined;
    // Same content, but its approval was cancelled meanwhile: ask again below.
    if (latest.status === VERSION.DRAFT || latest.status === VERSION.SENT || task?.status !== "CANCELLED") {
      return latest;
    }
  }
  await assertNotSending(facts.rfq.id, enquiry.id);
  if (latest?.status === VERSION.DRAFT) return updateDraftVersion(latest.id, content, user.sub);

  const submitted =
    latest?.status === VERSION.PENDING_APPROVAL || latest?.status === VERSION.APPROVED;
  if (latest && submitted) {
    await cancelQueued({ enquiryId: enquiry.id }, "Replaced by a new version.");
    const task = await latestApprovalTask("ENQUIRY", enquirySubject(latest.id));
    if (task) await cancelApproval(task, "The enquiry was edited.", user.sub);
    await setVersionStatus(latest.id, VERSION.SUPERSEDED);
  }
  const created = await insertEnquiryVersion(
    enquiry.id,
    (latest?.version ?? 0) + 1,
    content,
    user.sub,
  );
  await auditEnquiry(facts.rfq.id, enquiry.id, AUDIT_ACTIONS.ENQUIRY_VERSION_CREATED, user.sub, {
    versionId: created.id,
    version: created.version,
    contentHash: created.contentHash,
    replaces: latest?.id ?? null,
  });
  if (submitted) await submitVersion(facts, enquiry, created, user);
  return created;
};

const requireShortlistApproval = async (facts: SourcingFacts) => {
  if (await shortlistApproval(facts)) return;
  throw conflict(
    "The supplier shortlist is not approved, or it changed after it was approved. Submit it on the Suppliers tab.",
    "SHORTLIST_NOT_APPROVED",
  );
};

/** One enquiry per supplier on the approved shortlist. Safe to run again. */
export const prepareEnquiries = (rfqId: number, user: AuthUser) =>
  withTransaction(async () => {
    const facts = await refreshSourcing(rfqId, user.sub);
    assertInSourcing(facts.rfq);
    const packs = enquiryPacks(facts.lines);
    await requireShortlistApproval(facts);
    for (const [supplierId, items] of packs) await saveEnquiryItems(rfqId, supplierId, items);

    const { enquiries, versions, latest } = await loadEnquiries(rfqId);
    for (const enquiry of enquiries) {
      const items = packs.get(enquiry.supplierId);
      const current = latest.get(enquiry.id);
      if (items) {
        await reviseVersion(
          facts,
          { ...enquiry, items },
          current,
          await contentFor(facts, enquiry, items, current?.deadline ?? null, current?.terms ?? EMPTY_TERMS),
          user,
        );
        continue;
      }
      // No longer on the shortlist. What was sent to a supplier is never removed.
      const wasSent =
        enquiry.status === ENQUIRY_STATUSES.SENT ||
        versions.some((row) => row.enquiryId === enquiry.id && row.status === VERSION.SENT);
      if (wasSent) continue;
      await assertNotSending(rfqId, enquiry.id);
      await cancelQueued({ enquiryId: enquiry.id }, "The supplier was removed from the shortlist.");
      const task = current && (await latestApprovalTask("ENQUIRY", enquirySubject(current.id)));
      if (task) await cancelApproval(task, "The supplier was removed from the shortlist.", user.sub);
      await deleteEnquiry(enquiry.id);
      await auditEnquiry(rfqId, enquiry.id, AUDIT_ACTIONS.ENQUIRY_REMOVED, user.sub, {
        supplierId: enquiry.supplierId,
      });
    }
    await updateStage(rfqId, user.sub);
  });

/** Waiting for quotes once the newest version of every enquiry has gone out. */
export const updateStage = async (rfqId: number, actorId: number | null) => {
  const { latest } = await loadEnquiries(rfqId);
  if (!latest.size) return;
  const allSent = [...latest.values()].every((version) => version.status === VERSION.SENT);
  await updateRfqStatus(
    rfqId,
    allSent ? RFQ_STATUSES.WAITING_FOR_QUOTES : RFQ_STATUSES.SUPPLIER_ENQUIRY,
    actorId,
  );
};

const requireEnquiries = async (rfqId: number, enquiryIds: number[]) => {
  const { enquiries, latest } = await loadEnquiries(rfqId);
  return [...new Set(enquiryIds)].map((id) => {
    const enquiry = enquiries.find((row) => row.id === id);
    const version = latest.get(id);
    if (!enquiry || !version) {
      throw AppError(HTTP_STATUS.NOT_FOUND, "Enquiry not found on this RFQ.", {
        code: "ENQUIRY_NOT_FOUND",
      });
    }
    return { enquiry, version };
  });
};

/** Items as they are now; the stored copy may be older than the lines. */
const liveItems = (facts: SourcingFacts, enquiry: SupplierEnquiry) =>
  enquiryPacks(facts.lines).get(enquiry.supplierId) ?? [];

export const editEnquiryTerms = (
  rfqId: number,
  input: { enquiryIds: number[]; deadline: string | null; terms: EnquiryTerms },
  user: AuthUser,
) =>
  withTransaction(async () => {
    const facts = await refreshSourcing(rfqId, user.sub);
    assertInSourcing(facts.rfq);
    for (const { enquiry, version } of await requireEnquiries(rfqId, input.enquiryIds)) {
      const items = liveItems(facts, enquiry);
      if (!items.length) {
        throw conflict(
          `${enquiry.supplierName} is no longer on the shortlist.`,
          "ENQUIRY_NOT_ON_SHORTLIST",
        );
      }
      await reviseVersion(
        facts,
        { ...enquiry, items },
        version,
        await contentFor(facts, enquiry, items, input.deadline, input.terms),
        user,
      );
    }
    await updateStage(rfqId, user.sub);
  });

const assertUpToDate = async (
  facts: SourcingFacts,
  enquiry: SupplierEnquiry,
  version: EnquiryVersion,
) => {
  const live = await contentFor(
    facts,
    enquiry,
    liveItems(facts, enquiry),
    version.deadline,
    version.terms,
  );
  if (live.contentHash === version.contentHash) return;
  throw conflict(
    `The items or the supplier's details changed after the enquiry to ${enquiry.supplierName} was prepared. Prepare the enquiries again.`,
    "ENQUIRY_OUT_OF_DATE",
  );
};

export const submitEnquiries = (rfqId: number, enquiryIds: number[], user: AuthUser) =>
  withTransaction(async () => {
    const facts = await refreshSourcing(rfqId, user.sub);
    assertInSourcing(facts.rfq);
    await requireShortlistApproval(facts);
    for (const { enquiry, version } of await requireEnquiries(rfqId, enquiryIds)) {
      if (version.status !== VERSION.DRAFT) {
        throw conflict(
          `The enquiry to ${enquiry.supplierName} was already submitted.`,
          "ENQUIRY_NOT_DRAFT",
        );
      }
      await assertUpToDate(facts, enquiry, version);
      await submitVersion(facts, enquiry, version, user);
    }
  });

/**
 * The one check before an enquiry may leave, used when it is queued and again
 * right before it is sent. Throws unless everything still holds.
 */
export const requireSendable = async (rfqId: number, enquiryId: number, versionId?: number) => {
  const facts = await refreshSourcing(rfqId, null);
  assertInSourcing(facts.rfq);
  const [found] = await requireEnquiries(rfqId, [enquiryId]);
  const { enquiry, version } = found!;
  if (versionId && version.id !== versionId) {
    throw conflict("A newer version of this enquiry exists.", "ENQUIRY_SUPERSEDED");
  }
  const approval =
    version.status === VERSION.APPROVED &&
    (await validApproval("ENQUIRY", enquirySubject(version.id), versionPayload(facts, enquiry, version)));
  if (!approval) {
    throw conflict(
      `The enquiry to ${enquiry.supplierName} is not approved, so it cannot be sent.`,
      "ENQUIRY_NOT_APPROVED",
    );
  }
  await requireShortlistApproval(facts);
  if (enquiry.items.some((item) => isBarred(facts, item.lineItemId, enquiry.supplierId))) {
    throw conflict(`${enquiry.supplierName} is blocked.`, "SUPPLIER_BLOCKED");
  }
  await assertUpToDate(facts, enquiry, version);
  if (!version.deadline || Date.parse(version.deadline) <= Date.now()) {
    throw conflict(
      `The deadline for ${enquiry.supplierName} has passed. Set a new one.`,
      "ENQUIRY_DEADLINE_PASSED",
    );
  }
  return { facts, enquiry, version, approval };
};

/** Puts approved enquiries in the outbox. A version can only ever be queued once. */
export const queueEnquiries = (rfqId: number, enquiryIds: number[], user: AuthUser) =>
  withTransaction(async () => {
    await lockRfq(rfqId);
    for (const enquiryId of new Set(enquiryIds)) {
      const { version, approval } = await requireSendable(rfqId, enquiryId);
      const queued = await enqueueEnquiry({
        rfqId,
        enquiryId,
        enquiryVersionId: version.id,
        approvalTaskId: approval.id,
        payloadHash: approval.payloadHash,
        userId: user.sub,
      });
      if (!queued) {
        const existing = (await listRfqOutbox(rfqId)).find(
          (action) => action.enquiryVersionId === version.id,
        );
        // Already waiting: pressing Send twice changes nothing.
        if (!existing || !(await requeueAction(existing.id, user.sub))) continue;
      }
      await auditEnquiry(rfqId, enquiryId, AUDIT_ACTIONS.ENQUIRY_QUEUED, user.sub, {
        versionId: version.id,
        approvalTaskId: approval.id,
        contentHash: version.contentHash,
      });
    }
  });

/** Closing or deleting an RFQ stops what has not gone out and ends its approvals. */
export const stopSourcing = async (rfqId: number, reason: string, user: AuthUser) => {
  for (const enquiryId of await cancelQueued({ rfqId }, reason)) {
    await auditEnquiry(rfqId, enquiryId, AUDIT_ACTIONS.ENQUIRY_SEND_CANCELLED, user.sub, { reason });
  }
  for (const task of await listRfqApprovalTasks(rfqId)) {
    if (task.status === "PENDING") await cancelApproval(task, reason, user.sub);
  }
};

export const currentEnquiryPayload = async (task: ApprovalTask) => {
  const facts = await refreshSourcing(task.rfqId, null);
  const { enquiries, latest } = await loadEnquiries(task.rfqId);
  const enquiry = enquiries.find((row) => row.id === task.payload.enquiryId);
  const version = enquiry && latest.get(enquiry.id);
  if (!enquiry || version?.id !== task.payload.versionId) return null;
  if (!(await shortlistApproval(facts))) return null;
  try {
    await assertUpToDate(facts, enquiry, version!);
  } catch {
    return null;
  }
  return versionPayload(facts, enquiry, version!);
};

export const applyEnquiryDecision = (task: ApprovalTask, approved: boolean) =>
  setVersionStatus(
    Number(task.payload.versionId),
    // A rejected version may be edited again.
    approved ? VERSION.APPROVED : VERSION.DRAFT,
  );

export const buildSourcingView = async (rfqId: number): Promise<SourcingView> => {
  const facts = await loadSourcingFacts(rfqId);
  const [{ enquiries, versions, latest }, tasks, outbox, escalations, approval, task] =
    await Promise.all([
      loadEnquiries(rfqId),
      listRfqApprovalTasks(rfqId),
      listRfqOutbox(rfqId),
      listEscalations(rfqId),
      shortlistApproval(facts),
      latestApprovalTask("SHORTLIST", shortlistSubject(rfqId)),
    ]);
  const anySelected = facts.lines.some((line) =>
    (line.supplierMatches ?? []).some((match) => match.matchStatus === "SELECTED"),
  );
  return {
    eligibility: facts.eligibility,
    exceptions: tasks.filter((row) => row.scope === "EXCEPTION"),
    shortlist: {
      task: task ?? null,
      approved: Boolean(approval),
      canSubmit: anySelected && !approval && task?.status !== "PENDING",
    },
    escalations,
    enquiries: enquiries.flatMap((enquiry) => {
      const current = latest.get(enquiry.id);
      if (!current) return [];
      const delivery = outbox.find((row) => row.enquiryVersionId === current.id);
      return [
        {
          enquiryId: enquiry.id,
          current,
          versionCount: versions.filter((row) => row.enquiryId === enquiry.id).length,
          task: tasks.find((row) => row.id === current.approvalTaskId) ?? null,
          delivery: delivery
            ? {
                status: delivery.status,
                attempts: delivery.attempts,
                maxAttempts: delivery.maxAttempts,
                nextAttemptAt: delivery.nextAttemptAt,
                lastError: delivery.lastError,
              }
            : null,
        },
      ];
    }),
  };
};

/** Run after a change to lines or suppliers: ends every approval it outdated. */
export const refreshAfterChange = (rfqId: number, actorId: number | null) =>
  withTransaction(async () => {
    const facts = await refreshSourcing(rfqId, actorId);
    const { enquiries, latest } = await loadEnquiries(rfqId);
    for (const enquiry of enquiries) {
      const version = latest.get(enquiry.id);
      if (version?.status !== VERSION.PENDING_APPROVAL && version?.status !== VERSION.APPROVED) {
        continue;
      }
      try {
        await assertUpToDate(facts, enquiry, version);
      } catch {
        const task = await latestApprovalTask("ENQUIRY", enquirySubject(version.id));
        if (task) await cancelApproval(task, "What was submitted has changed.", actorId);
      }
    }
    return facts;
  });
