import { getPool, withTransaction } from "../../db/_shared/index.js";
import { recordAudit } from "../../db/audit/auditDb.js";
import { latestApprovalTask } from "../../db/approvals/approvalDb.js";
import {
  listProductCategories,
  loadSupplierFacts,
  saveEligibility,
  type SupplierFacts,
} from "../../db/rfq/eligibilityDb.js";
import { findRfqById, listActiveLineItems } from "../../db/rfq/rfqDb.js";
import { setSupplierMatchStatus } from "../../db/rfq/supplierMatchDb.js";
import { closeEscalation, listEscalations, openEscalation, updateEscalationNote } from "../../db/rfq/taskDb.js";
import type { ApprovalPayload, ApprovalTask } from "../../types/approvals.js";
import type { AuthUser } from "../../types/auth.js";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "../../types/audit.js";
import type { Rfq, RfqLineItem } from "../../types/rfq.js";
import { ELIGIBILITY, type SupplierEligibility } from "../../types/sourcing.js";
import { FIELD_MATCH_ROLES } from "../../types/templates.js";
import { AppError, HTTP_STATUS } from "../../utils/errors/index.js";
import { cancelIfChanged, requestApproval, validApproval } from "../approvals/approvalService.js";
import { checkSupplier } from "../suppliers/eligibility.js";
import {
  PRODUCT_MATCHING_JOB_STATUSES,
  RFQ_STATUSES,
  SUPPLIER_MATCH_METHODS,
  SUPPLIER_MATCH_STATUSES,
} from "./rfqConstants.js";
import { roleValues, selectedProductMatch } from "./supplierMatchService.js";

/** Stages in which suppliers are chosen and enquiries go out. */
const SOURCING_STATUSES: string[] = [
  RFQ_STATUSES.SUPPLIER_IDENTIFICATION,
  RFQ_STATUSES.SUPPLIER_ENQUIRY,
  RFQ_STATUSES.WAITING_FOR_QUOTES,
  RFQ_STATUSES.SUPPLIER_SELECTION,
];

/**
 * Suppliers may be touched only after the mandatory-field gate was passed,
 * which is what moves an RFQ into sourcing.
 */
export const assertInSourcing = (rfq: Rfq) => {
  if (!SOURCING_STATUSES.includes(rfq.status)) {
    throw AppError(
      HTTP_STATUS.BAD_REQUEST,
      "Suppliers can be chosen only after the mandatory fields are verified and matching has started.",
      { code: "RFQ_NOT_IN_SOURCING" },
    );
  }
  if (rfq.productMatchingStatus === PRODUCT_MATCHING_JOB_STATUSES.RUNNING) {
    throw AppError(HTTP_STATUS.CONFLICT, "Matching is still running. Try again shortly.", {
      code: "MATCHING_RUNNING",
    });
  }
};

const pairKey = (lineItemId: number, supplierId: number) => `${lineItemId}:${supplierId}`;
const today = () => new Date().toISOString().slice(0, 10);

export type SourcingFacts = {
  rfq: Rfq;
  lines: RfqLineItem[];
  suppliers: Map<number, SupplierFacts>;
  categories: Map<number, string[]>;
  eligibility: SupplierEligibility[];
  resultFor: (lineItemId: number, supplierId: number) => SupplierEligibility | undefined;
  /** Approved exceptions that still fit, by line and supplier. */
  exceptions: Map<string, ApprovalTask>;
};

export const supplierExceptionSubject = (lineItemId: number, supplierId: number) =>
  `supplier:${lineItemId}:${supplierId}`;

/** What an exception for a blocked supplier covers; null when it is not blocked. */
export const supplierExceptionPayload = (
  facts: Pick<SourcingFacts, "lines" | "suppliers" | "resultFor">,
  lineItemId: number,
  supplierId: number,
  justification: string,
): ApprovalPayload | null => {
  const line = facts.lines.find((row) => row.id === lineItemId);
  const result = facts.resultFor(lineItemId, supplierId);
  if (!line || result?.result !== ELIGIBILITY.BLOCKED) return null;
  return {
    kind: "SUPPLIER",
    lineItemId,
    item: line.customerItemNumber,
    description: line.description,
    supplierId,
    supplierName: facts.suppliers.get(supplierId)?.name ?? "",
    blockedBecause: result.reasons
      .filter((reason) => reason.result === ELIGIBILITY.BLOCKED)
      .map((reason) => reason.message),
    justification,
  };
};

/** Checks every supplier on every active line against today's data. Reads only. */
export const loadSourcingFacts = async (rfqId: number): Promise<SourcingFacts> => {
  const rfq = await findRfqById(rfqId);
  if (!rfq) {
    throw AppError(HTTP_STATUS.NOT_FOUND, "RFQ not found.", { code: "RFQ_NOT_FOUND" });
  }
  const lines = await listActiveLineItems(rfqId);
  const productOf = (line: RfqLineItem) => selectedProductMatch(line)?.productId ?? null;
  const [suppliers, productCategories] = await Promise.all([
    loadSupplierFacts(
      [...new Set(lines.flatMap((line) => (line.supplierMatches ?? []).map((match) => match.supplierId)))],
      rfqId,
    ),
    listProductCategories(lines.flatMap((line) => productOf(line) ?? [])),
  ]);
  const categories = new Map(
    lines.map((line) => {
      const values = [
        productCategories.get(productOf(line) ?? 0) ?? "",
        ...roleValues(line, rfq.templateFields, FIELD_MATCH_ROLES.CATEGORY),
      ];
      return [
        line.id,
        [...new Set(values.map((value) => value.trim().toUpperCase()).filter(Boolean))].sort(),
      ] as const;
    }),
  );
  const checkedAt = new Date().toISOString();
  const eligibility = lines.flatMap((line) =>
    (line.supplierMatches ?? []).flatMap((match): SupplierEligibility[] => {
      const supplier = suppliers.get(match.supplierId);
      if (!supplier) return [];
      return [
        {
          lineItemId: line.id,
          supplierId: match.supplierId,
          checkedAt,
          ...checkSupplier({
            supplier,
            matchMethod: match.matchMethod,
            lineCategories: categories.get(line.id) ?? [],
            deliveryPlace: `${rfq.deliveryLocation} ${rfq.deliveryAddress}`,
            today: today(),
          }),
        },
      ];
    }),
  );
  const byPair = new Map(
    eligibility.map((row) => [pairKey(row.lineItemId, row.supplierId), row]),
  );
  const facts: SourcingFacts = {
    rfq,
    lines,
    suppliers,
    categories,
    eligibility,
    resultFor: (lineItemId, supplierId) => byPair.get(pairKey(lineItemId, supplierId)),
    exceptions: new Map(),
  };
  for (const row of eligibility) {
    if (row.result !== ELIGIBILITY.BLOCKED) continue;
    const subject = supplierExceptionSubject(row.lineItemId, row.supplierId);
    const task = await latestApprovalTask("EXCEPTION", subject);
    if (!task) continue;
    const payload = supplierExceptionPayload(
      facts,
      row.lineItemId,
      row.supplierId,
      String(task.payload.justification ?? ""),
    );
    const valid = payload && (await validApproval("EXCEPTION", subject, payload));
    if (valid) facts.exceptions.set(pairKey(row.lineItemId, row.supplierId), valid);
  }
  return facts;
};

/** Blocked, and nobody with the authority has allowed it. */
export const isBarred = (facts: SourcingFacts, lineItemId: number, supplierId: number) =>
  facts.resultFor(lineItemId, supplierId)?.result === ELIGIBILITY.BLOCKED &&
  !facts.exceptions.has(pairKey(lineItemId, supplierId));

const selectedSuppliers = (line: RfqLineItem) =>
  (line.supplierMatches ?? []).filter(
    (match) => match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
  );

export const shortlistSubject = (rfqId: number) => `rfq:${rfqId}`;

/** What an approver of the shortlist agrees to. Any difference needs a new approval. */
export const shortlistPayload = (facts: SourcingFacts): ApprovalPayload => ({
  lines: [...facts.lines]
    .sort((a, b) => a.id - b.id)
    .map((line) => ({
      lineItemId: line.id,
      item: line.customerItemNumber,
      description: line.description,
      quantity: line.quantity,
      unitOfMeasure: line.unitOfMeasure,
      suppliers: selectedSuppliers(line)
        .sort((a, b) => a.supplierId - b.supplierId)
        .map((match) => {
          const result = facts.resultFor(line.id, match.supplierId);
          return {
            supplierId: match.supplierId,
            supplierName: match.supplierName,
            result: result?.result ?? null,
            reasons: result?.reasons.map((reason) => reason.message) ?? [],
            exceptionTaskId: facts.exceptions.get(pairKey(line.id, match.supplierId))?.id ?? null,
          };
        }),
    })),
});

export const shortlistApproval = (facts: SourcingFacts) =>
  validApproval("SHORTLIST", shortlistSubject(facts.rfq.id), shortlistPayload(facts));

const syncEscalations = async (facts: SourcingFacts) => {
  const open = new Map((await listEscalations(facts.rfq.id)).map((row) => [row.lineItemId, row.note]));
  for (const line of facts.lines) {
    const matches = line.supplierMatches ?? [];
    const usable = matches.some((match) => !isBarred(facts, line.id, match.supplierId));
    if (usable) {
      if (open.has(line.id)) await closeEscalation(facts.rfq.id, line.id);
      continue;
    }
    const note = matches.length
      ? `Line ${line.customerItemNumber}: every supplier found is blocked. Find another supplier or ask for an exception.`
      : `Line ${line.customerItemNumber}: no supplier was found. Add one.`;
    if (!open.has(line.id)) await openEscalation(facts.rfq.id, line.id, note);
    else if (open.get(line.id) !== note) await updateEscalationNote(facts.rfq.id, line.id, note);
  }
};

/** Take it first in a transaction that changes an RFQ, so two of them wait instead of deadlocking. */
export const lockRfq = (rfqId: number) =>
  getPool().query("SELECT id FROM rfqs WHERE id = $1 FOR UPDATE", [rfqId]);

/**
 * Run after anything that can change who may be asked: stores a fresh check,
 * unticks suppliers that became blocked, raises or closes escalations, and
 * cancels a shortlist approval that no longer matches.
 */
export const refreshSourcing = (rfqId: number, actorId: number | null): Promise<SourcingFacts> =>
  withTransaction(async () => {
    await lockRfq(rfqId);
    let facts = await loadSourcingFacts(rfqId);
    let unticked = 0;
    for (const line of facts.lines) {
      for (const match of selectedSuppliers(line)) {
        if (!isBarred(facts, line.id, match.supplierId)) continue;
        await setSupplierMatchStatus(
          line.id,
          match.supplierId,
          // Automatic matches are looked up again next time; hand-picked ones stay listed.
          match.matchMethod === SUPPLIER_MATCH_METHODS.MANUAL
            ? SUPPLIER_MATCH_STATUSES.UNSELECTED
            : SUPPLIER_MATCH_STATUSES.SUGGESTED,
        );
        unticked += 1;
      }
    }
    if (unticked) facts = await loadSourcingFacts(rfqId);
    await saveEligibility(rfqId, facts.eligibility);
    await syncEscalations(facts);
    await cancelIfChanged("SHORTLIST", shortlistSubject(rfqId), shortlistPayload(facts), actorId);
    return facts;
  });

export const auditSupplierChoice = (
  rfqId: number,
  user: AuthUser,
  data: Record<string, unknown>,
) =>
  recordAudit({
    actorId: user.sub,
    action: AUDIT_ACTIONS.SUPPLIERS_SELECTED,
    entityType: AUDIT_ENTITIES.RFQ,
    entityId: rfqId,
    rfqId,
    data,
  });

/** Everyone who ticked, unticked or added a supplier on this RFQ. */
const shortlistPreparers = async (rfqId: number): Promise<number[]> => {
  const { rows } = await getPool().query<{ actor_id: number }>(
    `SELECT DISTINCT actor_id FROM audit_events
     WHERE rfq_id = $1 AND action = $2 AND actor_id IS NOT NULL`,
    [rfqId, AUDIT_ACTIONS.SUPPLIERS_SELECTED],
  );
  return rows.map((row) => row.actor_id);
};

/** Throws when a supplier is blocked on a line and has no approved exception. */
export const assertNotBarred = (facts: SourcingFacts, lineItemId: number, supplierId: number) => {
  if (!isBarred(facts, lineItemId, supplierId)) return;
  const reasons = facts
    .resultFor(lineItemId, supplierId)!
    .reasons.filter((reason) => reason.result === ELIGIBILITY.BLOCKED)
    .map((reason) => reason.message);
  throw AppError(
    HTTP_STATUS.BAD_REQUEST,
    `${facts.suppliers.get(supplierId)?.name ?? "This supplier"} is blocked: ${reasons.join(" ")} Ask for an exception to use it.`,
    { code: "SUPPLIER_BLOCKED", details: { reasons } },
  );
};

export const submitShortlist = (rfqId: number, user: AuthUser) =>
  withTransaction(async () => {
    const facts = await refreshSourcing(rfqId, user.sub);
    assertInSourcing(facts.rfq);
    const chosen = facts.lines.filter((line) => selectedSuppliers(line).length);
    if (!chosen.length) {
      throw AppError(HTTP_STATUS.BAD_REQUEST, "Select at least one supplier.", {
        code: "SUPPLIER_REQUIRED",
      });
    }
    return requestApproval({
      rfqId,
      scope: "SHORTLIST",
      subject: shortlistSubject(rfqId),
      title: `Supplier shortlist for ${facts.rfq.internalId}`,
      payload: shortlistPayload(facts),
      facts: {
        categories: [...new Set(chosen.flatMap((line) => facts.categories.get(line.id) ?? []))],
        value: null,
      },
      preparerIds: await shortlistPreparers(rfqId),
      user,
    });
  });
