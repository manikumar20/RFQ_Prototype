import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/useAuth";
import { API_ERROR_CODES } from "@/constants/api";
import { backPathForPath } from "@/constants/nav";
import { PATHS } from "@/constants/paths";
import { PageActions, PageStatus } from "@/components/feedback/PageStatus";
import { usePageTitle } from "@/components/layout/PageTitle";
import { EnquiryPreviewDialog } from "@/components/rfq/EnquiryPreviewDialog";
import { EnquirySteps, isOnItsWay } from "@/components/rfq/EnquirySteps";
import { QuotesTab } from "@/components/rfq/QuotesTab";
import { RfqDetailsTab } from "@/components/rfq/RfqDetailsTab";
import { RfqDocumentsTab } from "@/components/rfq/RfqDocumentsTab";
import { RfqEnquiriesTab } from "@/components/rfq/RfqEnquiriesTab";
import {
  RfqLineItemsPanel,
  type DeactivateReason,
} from "@/components/rfq/RfqLineItemsPanel";
import { ShortlistPanel } from "@/components/rfq/ShortlistPanel";
import { SpecReviewTab } from "@/components/rfq/SpecReviewTab";
import { UnifiedSuppliersPanel } from "@/components/rfq/UnifiedSuppliersPanel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormSkeleton } from "@/components/ui/skeleton";
import { TablePagination } from "@/components/ui/table-pagination";
import { Tabs } from "@/components/ui/tabs";
import {
  DOCUMENT_EXTRACTION_STATUSES,
  LINE_ENQUIRY_STATES,
  LINE_PROGRESS_FILTER_LABELS,
  LINE_PROGRESS_FILTER_STATES,
  LINE_PROGRESS_FILTERS,
  LOOKUP_PAGE_SIZE,
  MASTER_STATUSES,
  PRODUCT_MATCHING_JOB_STATUSES,
  RFQ_DETAIL_TAB_ITEMS,
  RFQ_DETAIL_TAB_PARAM,
  RFQ_DETAIL_TABS,
  RFQ_PAGE_SIZE,
  RFQ_POLL_ACTIVE_MS,
  RFQ_POLL_IDLE_MS,
  rfqAssigneeRequired,
  rfqIsFinished,
  rfqStatusReached,
  RFQ_STATUSES,
  SUPPLIER_MATCH_STATUSES,
  rfqDocumentsLocked,
  type LineEnquiryState,
  type LineProgressFilter,
  type RfqDetailTab,
  type RfqOutcome,
} from "@/constants/rfq";
import { isAdminRole } from "@/constants/roles";
import { LONG_TOAST_DURATION_MS } from "@/constants/ui";
import { env } from "@/config/env";
import { getAccessToken } from "@/auth/session";
import { optionalTemplateFields } from "@/lib/extraFields";
import {
  headerFromRfq,
  headerSignature,
  isBlankLine,
  lineEnquiryState,
  lineFieldErrors,
  lineFromItem,
  documentMatchesQuery,
  lineMatchesQuery,
  lineNeedsSupplierReview,
  linePayload,
  supplierLineMatchesQuery,
  lineSignature,
  mergeIncomingDocuments,
  mergeLineStates,
  newDraftLine,
  nextUnusedItemNumber,
  pagedSlice,
  progressCount,
  sentSuppliersByLine,
  replaceServerLines,
  toDraftLine,
  type DraftLine,
} from "@/lib/rfqDraft";
import { ApiError } from "@/services/client";
import {
  addLineSupplierMatch,
  assignRfq,
  chooseRfqTemplate,
  confirmLineProductMatch,
  setSupplierSelection,
  createLineSupplier,
  createLineItem,
  deleteLineItem,
  deleteRfqDocument,
  deleteRfqDocumentGroup,
  downloadRfqDocument,
  downloadSourceEmail,
  extractRfqDocument,
  extractRfqEmailBody,
  getRfq,
  previewSupplierEnquiries,
  setLineItemActive,
  setRfqOutcome,
  startProductMatching,
  updateLineItem,
  updateRfq,
  uploadRfqDocument,
  uploadRfqDocumentGroup,
} from "@/services/rfqService";
import {
  getSourcing,
  requestSupplierException,
  submitShortlist,
} from "@/services/sourcingService";
import { listSuppliers } from "@/services/supplierService";
import { listTemplates } from "@/services/templateService";
import { listAssignableUsers } from "@/services/usersService";
import type { SourcingView } from "@/types/approvals";
import type {
  EnquiryPreview,
  RfqDetail,
  RfqDocument,
  RfqHeaderInput,
  RfqLineItem,
  LineSupplierMatch,
  RfqLineItemInput,
  Supplier,
  SupplierInput,
  User,
} from "@/types/rfq";
import type { LineItemTemplate } from "@/types/templates";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lines listed in the missing-fields toast; the rest are counted. */
const MISSING_FIELDS_TOAST_LINES = 5;

const buyerEmailError = (value: string) => {
  const email = value.trim();
  if (!email) return "Buyer email is required.";
  return EMAIL_PATTERN.test(email) ? "" : "Please enter a valid buyer email.";
};

type MissingFieldsLine = {
  lineItemId: number;
  customerItemNumber: string;
  missing: string[];
};

const templateExtraKeys = (detail: RfqDetail) =>
  optionalTemplateFields(detail.templateFields).map((field) => field.key);

/** The guided order of the RFQ tabs, followed by the Next button. */
const NEXT_STEP: Partial<Record<RfqDetailTab, RfqDetailTab>> = {
  [RFQ_DETAIL_TABS.DETAILS]: RFQ_DETAIL_TABS.DOCS,
  [RFQ_DETAIL_TABS.DOCS]: RFQ_DETAIL_TABS.LINES,
  [RFQ_DETAIL_TABS.LINES]: RFQ_DETAIL_TABS.REVIEW,
  [RFQ_DETAIL_TABS.REVIEW]: RFQ_DETAIL_TABS.SUPPLIERS,
  [RFQ_DETAIL_TABS.SUPPLIERS]: RFQ_DETAIL_TABS.ENQUIRIES,
  [RFQ_DETAIL_TABS.ENQUIRIES]: RFQ_DETAIL_TABS.QUOTES,
};

export const RfqDetailPage = () => {
  const { rfqId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname, state: locationState } = useLocation();
  const rawTab = searchParams.get(RFQ_DETAIL_TAB_PARAM);
  const tab: RfqDetailTab =
    rawTab === RFQ_DETAIL_TABS.LINES ||
    rawTab === RFQ_DETAIL_TABS.DOCS ||
    rawTab === RFQ_DETAIL_TABS.REVIEW ||
    rawTab === RFQ_DETAIL_TABS.SUPPLIERS ||
    rawTab === RFQ_DETAIL_TABS.ENQUIRIES ||
    rawTab === RFQ_DETAIL_TABS.QUOTES
      ? rawTab
      : RFQ_DETAIL_TABS.DETAILS;
  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    if (next === RFQ_DETAIL_TABS.DETAILS) params.delete(RFQ_DETAIL_TAB_PARAM);
    else params.set(RFQ_DETAIL_TAB_PARAM, next);
    setSearchParams(params, { replace: true });
  };
  const canAssign = user ? isAdminRole(user.role) : false;
  const savedRef = useRef(false);
  const baselineIdsRef = useRef<Set<number>>(new Set());
  const baselineDocIdsRef = useRef<Set<number>>(new Set());
  const baselineReadyRef = useRef(false);
  const pendingIdsRef = useRef<Set<number>>(new Set());
  const pendingDocIdsRef = useRef<Set<number>>(new Set());
  const savedLineSigsRef = useRef<Map<number, string>>(new Map());
  const savedHeaderSigRef = useRef("");
  const extractingIdsRef = useRef<Set<number>>(new Set());
  const matchingStatusRef = useRef<string | undefined>(undefined);

  const [rfq, setRfq] = useState<RfqDetail | null>(null);
  usePageTitle(rfq?.internalId ? `RFQ Detail - (${rfq.internalId})` : null);
  const [header, setHeader] = useState<RfqHeaderInput>({
    customerRfqNumber: "",
    customer: "",
    companyName: "",
    deliveryAddress: "",
    receivedDate: "",
    closingDate: "",
    closingTime: "",
    deliveryDate: "",
    docNumber: "",
    buyerEmail: "",
    deliveryLocation: "",
  });
  const [users, setUsers] = useState<User[]>([]);
  const [assignUserId, setAssignUserId] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [lineSearch, setLineSearch] = useState("");
  const [docSearch, setDocSearch] = useState("");
  const [enquirySearch, setEnquirySearch] = useState("");
  const [linePage, setLinePage] = useState(1);
  const [linePageSize, setLinePageSize] = useState(RFQ_PAGE_SIZE);
  const [supplierPage, setSupplierPage] = useState(1);
  const [supplierPageSize, setSupplierPageSize] = useState(RFQ_PAGE_SIZE);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<
    "save" | "complete" | "close" | "document" | "group" | "template" | null
  >(null);
  const [templates, setTemplates] = useState<LineItemTemplate[]>([]);
  const [buyerEmailMessage, setBuyerEmailMessage] = useState("");
  const [templateSaving, setTemplateSaving] = useState(false);
  const [pendingTemplateId, setPendingTemplateId] = useState<number | null>(
    null,
  );
  const [showInactive, setShowInactive] = useState(false);
  const [activeBusyKey, setActiveBusyKey] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previews, setPreviews] = useState<EnquiryPreview[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmingMatchKey, setConfirmingMatchKey] = useState<string | null>(
    null,
  );
  const [startingMatch, setStartingMatch] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [progressFilter, setProgressFilter] = useState<LineProgressFilter>(
    LINE_PROGRESS_FILTERS.ALL,
  );
  // Unsaved supplier ticks, `${lineId}:${supplierId}` -> status. Shown on top
  // of the server's lines and sent with Save, so refreshes never undo them.
  const [tickEdits, setTickEdits] = useState<
    Record<string, LineSupplierMatch["matchStatus"]>
  >({});
  const [addingSupplierKey, setAddingSupplierKey] = useState<string | null>(
    null,
  );
  const [addSupplierByLine, setAddSupplierByLine] = useState<
    Record<string, string>
  >({});
  const [supplierOptions, setSupplierOptions] = useState<Supplier[]>([]);
  const [sourcing, setSourcing] = useState<SourcingView | null>(null);
  const [sourcingBusy, setSourcingBusy] = useState(false);
  const [editingTerms, setEditingTerms] = useState<number[] | null>(null);
  const [documentToDelete, setDocumentToDelete] = useState<number | null>(null);
  const [groupToDelete, setGroupToDelete] = useState<string | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [groupUploadOpen, setGroupUploadOpen] = useState(false);
  const [extractingEmail, setExtractingEmail] = useState(false);
  const [uploadingGroup, setUploadingGroup] = useState(false);
  const [startingExtractionId, setStartingExtractionId] = useState<
    number | null
  >(null);

  const rememberSavedLines = (detail: RfqDetail) => {
    const extraKeys = templateExtraKeys(detail);
    savedLineSigsRef.current = new Map(
      (detail.lineItems ?? []).map((item) => [
        item.id,
        lineSignature(lineFromItem(item), extraKeys),
      ]),
    );
  };

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const detail = await getRfq(rfqId);
      setRfq(detail);
      setHeader(headerFromRfq(detail));
      setLines((detail.lineItems ?? []).map(toDraftLine));
      savedHeaderSigRef.current = headerSignature(headerFromRfq(detail));
      rememberSavedLines(detail);
      if (!baselineReadyRef.current) {
        baselineIdsRef.current = new Set(
          (detail.lineItems ?? []).map((item) => item.id),
        );
        baselineDocIdsRef.current = new Set(
          (detail.documents ?? []).map((doc) => doc.id),
        );
        baselineReadyRef.current = true;
      }
      setAssignUserId(
        detail.assignedUserId ? String(detail.assignedUserId) : "",
      );
    } catch (err) {
      setRfq(null);
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load RFQ. Backend get API is not available yet.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTickEdits({});
    void load();
    if (canAssign) {
      listAssignableUsers()
        .then((data) => setUsers(data.items))
        .catch(() => setUsers([]));
    }
  }, [rfqId, canAssign]);

  useEffect(() => {
    listTemplates()
      .then(setTemplates)
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    if (tab !== RFQ_DETAIL_TABS.SUPPLIERS) return;
    listSuppliers({
      pageSize: LOOKUP_PAGE_SIZE,
      status: MASTER_STATUSES.ACTIVE,
    })
      .then((data) => setSupplierOptions(data.items))
      .catch(() => setSupplierOptions([]));
  }, [tab]);

  const runningDocuments = (rfq?.documents ?? []).filter(
    (doc) =>
      doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.RUNNING ||
      doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.PENDING,
  );
  const extracting = runningDocuments.length > 0;
  const matchingRunning =
    rfq?.productMatchingStatus === PRODUCT_MATCHING_JOB_STATUSES.RUNNING;
  const canStartMatching =
    rfq?.status === RFQ_STATUSES.REVIEW &&
    !matchingRunning &&
    !startingMatch &&
    lines.some((line) => line.id !== null && line.isActive);
  const finished = rfq ? rfqIsFinished(rfq.status) : false;
  const documentsLocked = rfq ? rfqDocumentsLocked(rfq.status) : false;
  const lineItemsLocked = documentsLocked;
  const templateLocked = documentsLocked || finished || matchingRunning;
  const extraFieldDefs = optionalTemplateFields(rfq?.templateFields);
  const extraKeys = extraFieldDefs.map((field) => field.key);
  const canExtract =
    Boolean(rfq?.assignedUserId) &&
    Boolean(rfq?.templateId) &&
    !documentsLocked;
  const extractBlockedMessage = !rfq?.assignedUserId
    ? "Assign a user before extracting documents."
    : "Select an RFQ template on Details before extracting documents.";
  const canSelectSuppliers =
    Boolean(rfq) &&
    (rfq?.status === RFQ_STATUSES.SUPPLIER_IDENTIFICATION ||
      rfq?.status === RFQ_STATUSES.SUPPLIER_ENQUIRY) &&
    !matchingRunning;
  const hasSelectedSupplier = lines.some((line) =>
    line.supplierMatches.some(
      (match) => match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
    ),
  );

  const matchingCompleted =
    Boolean(rfq) &&
    (rfq?.productMatchingStatus === PRODUCT_MATCHING_JOB_STATUSES.COMPLETED ||
      (rfq
        ? rfqStatusReached(rfq.status, RFQ_STATUSES.SUPPLIER_IDENTIFICATION)
        : false));
  const lineItemsReady =
    Boolean(rfq) &&
    (extracting ||
      lines.length > 0 ||
      (rfq ? rfqStatusReached(rfq.status, RFQ_STATUSES.REVIEW) : false));
  const suppliersReady = matchingCompleted && !matchingRunning;
  const enquiriesReady =
    suppliersReady &&
    (hasSelectedSupplier ||
      (rfq?.enquiries ?? []).length > 0 ||
      (rfq
        ? rfqStatusReached(rfq.status, RFQ_STATUSES.SUPPLIER_ENQUIRY)
        : false));
  const documentsReady =
    Boolean(rfq?.assignedUserId) ||
    documentsLocked ||
    (rfq?.documents ?? []).length > 0;
  const tabInfoFor = (id: RfqDetailTab) => {
    if (id === RFQ_DETAIL_TABS.DOCS) {
      if (!documentsReady) {
        return "Assign a user on Details before uploading or extracting documents.";
      }
      if (documentsLocked) {
        return "Documents are locked after matching has started.";
      }
      if (!canExtract) {
        return extractBlockedMessage;
      }
      return undefined;
    }
    if (id === RFQ_DETAIL_TABS.LINES) {
      if (!lineItemsReady) {
        return extracting || rfq?.status === RFQ_STATUSES.EXTRACTION
          ? "Line items appear on this ticket when extraction finishes."
          : "Upload documents, or add line items here by hand.";
      }
      if (lineItemsLocked) {
        return "Line items cannot be changed after matching has started.";
      }
      return undefined;
    }
    if (id === RFQ_DETAIL_TABS.SUPPLIERS) {
      if (matchingRunning) {
        return "Suppliers appear here when product matching finishes.";
      }
      if (!matchingCompleted) {
        return "Verify the mandatory fields on Spec review, then match suppliers.";
      }
      return undefined;
    }
    if (id === RFQ_DETAIL_TABS.ENQUIRIES) {
      if (matchingRunning) {
        return "Enquiry packs appear here when matching finishes and suppliers are selected.";
      }
      if (!matchingCompleted) {
        return "Match suppliers first. Enquiries open when matching finishes.";
      }
      if (!enquiriesReady) {
        return "Review and confirm suppliers first. Enquiry packs are built from those selections.";
      }
      return undefined;
    }
    return undefined;
  };
  const detailTabItems = RFQ_DETAIL_TAB_ITEMS.map((item) => ({
    ...item,
    info: tabInfoFor(item.id),
  }));
  const lineQuery = lineSearch.trim().toLowerCase();
  const inactiveLineCount = lines.filter(
    (line) => line.id !== null && !line.isActive,
  ).length;
  const docQuery = docSearch.trim().toLowerCase();
  const filteredDocuments = (rfq?.documents ?? []).filter((doc) =>
    documentMatchesQuery(doc, docQuery),
  );
  const filteredLines = lines.filter(
    (line) =>
      (showInactive || line.isActive) && lineMatchesQuery(line, lineQuery),
  );
  const pagedLines = pagedSlice(filteredLines, linePage, linePageSize);
  // Lines as shown on the Suppliers and Enquiries tabs: saved ticks plus unsaved edits.
  const tickEditCount = Object.keys(tickEdits).length;
  const viewLines = tickEditCount
    ? lines.map((line) =>
        line.id === null
          ? line
          : {
              ...line,
              supplierMatches: line.supplierMatches.map((match) => {
                const edit = tickEdits[`${line.id}:${match.supplierId}`];
                return edit ? { ...match, matchStatus: edit } : match;
              }),
            },
      )
    : lines;
  // Enquiry progress per active line, for the statistics and their filters.
  const sentByLine = sentSuppliersByLine(rfq?.enquiries);
  const enquiryStateFor = (line: DraftLine) =>
    lineEnquiryState(line, sentByLine);
  const trackedLines = viewLines.filter(
    (line) => line.id !== null && line.isActive,
  );
  const lineStateCounts: Record<LineEnquiryState, number> = {
    [LINE_ENQUIRY_STATES.NO_MATCH]: 0,
    [LINE_ENQUIRY_STATES.READY]: 0,
    [LINE_ENQUIRY_STATES.PARTLY_SENT]: 0,
    [LINE_ENQUIRY_STATES.SENT]: 0,
  };
  trackedLines.forEach((line) => {
    lineStateCounts[enquiryStateFor(line)] += 1;
  });
  const filteredSupplierLines = trackedLines.filter(
    (line) =>
      supplierLineMatchesQuery(line, lineQuery) &&
      LINE_PROGRESS_FILTER_STATES[progressFilter].includes(
        enquiryStateFor(line),
      ),
  );
  const sortedSupplierLines = [
    ...filteredSupplierLines.filter(lineNeedsSupplierReview),
    ...filteredSupplierLines.filter((line) => !lineNeedsSupplierReview(line)),
  ];
  const pagedSupplierLines = pagedSlice(
    sortedSupplierLines,
    supplierPage,
    supplierPageSize,
  );
  const showLinePagination =
    tab === RFQ_DETAIL_TABS.LINES && lineItemsReady && pagedLines.total > 0;
  const showSupplierPagination =
    tab === RFQ_DETAIL_TABS.SUPPLIERS &&
    suppliersReady &&
    filteredSupplierLines.length > 0;

  // Save is enabled only when the open tab has unsaved changes (the same
  // comparisons saveHeader makes).
  const selectedAssigneeId = Number(assignUserId);
  const selectedAssignee =
    assignUserId &&
    Number.isInteger(selectedAssigneeId) &&
    selectedAssigneeId >= 1
      ? selectedAssigneeId
      : null;
  const assigneeDirty =
    canAssign &&
    Boolean(rfq) &&
    selectedAssignee !== (rfq?.assignedUserId ?? null);
  const headerDirty =
    Boolean(rfq) && headerSignature(header) !== savedHeaderSigRef.current;
  const linesDirty = lines.some((line) =>
    line.id === null
      ? !isBlankLine(line)
      : lineSignature(linePayload(line, extraKeys), extraKeys) !==
        savedLineSigsRef.current.get(line.id),
  );
  const tabHasChanges =
    tab === RFQ_DETAIL_TABS.DETAILS
      ? headerDirty || assigneeDirty
      : tab === RFQ_DETAIL_TABS.LINES
        ? linesDirty
        : tab === RFQ_DETAIL_TABS.SUPPLIERS ||
            tab === RFQ_DETAIL_TABS.ENQUIRIES
          ? tickEditCount > 0
          : false;

  // Next button: label and, when it cannot be used yet, why.
  const nextTab = NEXT_STEP[tab];
  const viewHasSelectedSupplier = viewLines.some(
    (line) =>
      line.isActive &&
      line.supplierMatches.some(
        (match) => match.matchStatus === SUPPLIER_MATCH_STATUSES.SELECTED,
      ),
  );
  const nextLabel =
    tab === RFQ_DETAIL_TABS.REVIEW && !matchingCompleted && !matchingRunning
      ? "Next: Match Suppliers"
      : `Next: ${RFQ_DETAIL_TAB_ITEMS.find((item) => item.id === nextTab)?.label ?? ""}`;
  const nextBlockedReason = (() => {
    if (tab === RFQ_DETAIL_TABS.DOCS) {
      if (extracting) return "Wait for extraction to finish.";
      if (!lineItemsReady && (rfq?.documents ?? []).length) {
        return "Extract the documents first.";
      }
    }
    if (tab === RFQ_DETAIL_TABS.LINES || tab === RFQ_DETAIL_TABS.REVIEW) {
      if (extracting) return "Wait for extraction to finish.";
      if (!lines.some((line) => line.isActive && !isBlankLine(line))) {
        return "Add at least one active line item.";
      }
      if (
        !matchingCompleted &&
        !matchingRunning &&
        rfq?.status !== RFQ_STATUSES.REVIEW &&
        // Typed lines need no extraction.
        (rfq?.documents ?? []).length > 0
      ) {
        return "Line items must finish extraction before matching.";
      }
    }
    if (tab === RFQ_DETAIL_TABS.SUPPLIERS) {
      if (!suppliersReady) return "Wait for supplier matching to finish.";
      if (!viewHasSelectedSupplier) {
        return "Tick at least one supplier to build enquiries.";
      }
    }
    return "";
  })();

  const applyPolledDetail = (detail: RfqDetail) => {
    setRfq((current) =>
      current
        ? {
            ...current,
            status: detail.status,
            productMatchingStatus: detail.productMatchingStatus,
            lineItems: detail.lineItems,
            documents: detail.documents,
            sources: detail.sources,
            enquiries: detail.enquiries ?? [],
            activeLineCount: detail.activeLineCount,
            inactiveLineCount: detail.inactiveLineCount,
            totalQuantity: detail.totalQuantity,
            templateId: detail.templateId,
            templateName: detail.templateName,
            templateFields: detail.templateFields,
            headerFields: detail.headerFields,
          }
        : detail,
    );
    setLines((current) => replaceServerLines(current, detail.lineItems ?? []));
  };

  const applyLineStates = (detail: RfqDetail) => {
    setRfq((current) =>
      current
        ? {
            ...current,
            lineItems: detail.lineItems,
            documents: detail.documents,
            activeLineCount: detail.activeLineCount,
            inactiveLineCount: detail.inactiveLineCount,
            totalQuantity: detail.totalQuantity,
          }
        : detail,
    );
    setLines((current) => mergeLineStates(current, detail.lineItems ?? []));
  };

  useEffect(() => {
    const runningIds = new Set(
      (rfq?.documents ?? [])
        .filter(
          (doc) =>
            doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.RUNNING ||
            doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.PENDING,
        )
        .map((doc) => doc.id),
    );
    extractingIdsRef.current.forEach((id) => {
      const doc = (rfq?.documents ?? []).find((row) => row.id === id);
      if (doc?.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.FAILED) {
        toast.error(`${doc.fileName}: ${doc.extractionError}`);
      }
    });
    extractingIdsRef.current = runningIds;
  }, [rfq?.documents]);

  useEffect(() => {
    const previous = matchingStatusRef.current;
    const next = rfq?.productMatchingStatus;
    if (
      previous === PRODUCT_MATCHING_JOB_STATUSES.RUNNING &&
      next === PRODUCT_MATCHING_JOB_STATUSES.COMPLETED
    ) {
      toast.success("Matching complete.");
    }
    if (
      previous === PRODUCT_MATCHING_JOB_STATUSES.RUNNING &&
      next === PRODUCT_MATCHING_JOB_STATUSES.NONE
    ) {
      toast.error("Matching failed.");
    }
    matchingStatusRef.current = next;
  }, [rfq?.productMatchingStatus]);

  const waitingForQuotes = rfq?.status === RFQ_STATUSES.WAITING_FOR_QUOTES;

  // The RFQ leaves Extraction shortly after its last document finishes; keep
  // polling until then, or the next step stays disabled until a reload.
  const extractionOpen =
    extracting || rfq?.status === RFQ_STATUSES.EXTRACTION;
  const sending = Boolean(sourcing?.enquiries.some(isOnItsWay));

  const loadSourcing = () =>
    getSourcing(rfqId)
      .then(setSourcing)
      .catch(() => undefined);
  const showsSourcing =
    suppliersReady &&
    (tab === RFQ_DETAIL_TABS.SUPPLIERS || tab === RFQ_DETAIL_TABS.ENQUIRIES);
  // `rfq` changes on every reload, so both always show the same moment.
  useEffect(() => {
    if (showsSourcing) void loadSourcing();
  }, [showsSourcing, rfq]);

  /** After an approval step: lines, enquiries and approvals may all differ. */
  const reloadSourcing = async () => {
    try {
      applyPolledDetail(await getRfq(rfqId));
    } catch {
      await loadSourcing();
    }
  };

  const runSourcing = async (
    action: () => Promise<SourcingView>,
    message: string,
  ) => {
    setSourcingBusy(true);
    try {
      setSourcing(await action());
      toast.success(message);
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to save.");
      void loadSourcing();
      return false;
    } finally {
      setSourcingBusy(false);
    }
  };

  useEffect(() => {
    if (!extractionOpen && !matchingRunning && !waitingForQuotes && !sending) {
      return;
    }
    const load = () => {
      void getRfq(rfqId)
        .then(applyPolledDetail)
        .catch(() => undefined);
    };
    load();
    const poll = window.setInterval(
      load,
      extractionOpen || matchingRunning || sending
        ? RFQ_POLL_ACTIVE_MS
        : RFQ_POLL_IDLE_MS,
    );
    return () => window.clearInterval(poll);
  }, [extractionOpen, matchingRunning, waitingForQuotes, sending, rfqId]);

  useEffect(() => {
    const discardUnsaved = (keepalive: boolean) => {
      if (savedRef.current) return;
      const ids = [...pendingIdsRef.current];
      const docIds = [...pendingDocIdsRef.current];
      pendingIdsRef.current.clear();
      pendingDocIdsRef.current.clear();
      const token = getAccessToken();
      const authHeaders: Record<string, string> = {};
      if (token) {
        authHeaders.Authorization = `Bearer ${token}`;
      }
      ids.forEach((id) => {
        if (keepalive) {
          void fetch(`${env.apiUrl}/api/rfqs/${rfqId}/line-items/${id}`, {
            method: "DELETE",
            headers: authHeaders,
            keepalive: true,
            cache: "no-store",
          });
          return;
        }
        void deleteLineItem(rfqId, id);
      });
      docIds.forEach((id) => {
        if (keepalive) {
          void fetch(`${env.apiUrl}/api/rfqs/${rfqId}/documents/${id}`, {
            method: "DELETE",
            headers: authHeaders,
            keepalive: true,
            cache: "no-store",
          });
          return;
        }
        void deleteRfqDocument(rfqId, id);
      });
    };
    const onPageHide = () => discardUnsaved(true);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      discardUnsaved(false);
    };
  }, [rfqId]);

  /** Saves every pending change; true when saved or nothing was pending. */
  const saveHeader = async ({ quiet = false } = {}): Promise<boolean> => {
    const toSave = lines.filter((line) => line.id || !isBlankLine(line));
    const used = toSave
      .map((line) => line.customerItemNumber.trim())
      .filter(Boolean);
    const prepared = toSave.map((line) => {
      const payload = linePayload(line, extraKeys);
      if (!payload.customerItemNumber.trim()) {
        const next = nextUnusedItemNumber(used);
        used.push(next);
        payload.customerItemNumber = next;
      }
      return { key: line.key, id: line.id, payload };
    });
    const invalidKeys = new Set(
      prepared
        .filter((row) => {
          const errors = lineFieldErrors(row.payload);
          return Boolean(errors.description || errors.quantity);
        })
        .map((row) => row.key),
    );
    if (invalidKeys.size > 0) {
      const firstInvalidKey =
        prepared.find((row) => invalidKeys.has(row.key))?.key ?? null;
      setLines((current) =>
        current.map((line) => {
          const match = prepared.find((row) => row.key === line.key);
          if (!match) return { ...line, open: false };
          return {
            ...line,
            ...match.payload,
            open: line.key === firstInvalidKey,
          };
        }),
      );
      setTab(RFQ_DETAIL_TABS.LINES);
      toast.error("Fill in Short Description and Quantity on the open line.");
      return false;
    }

    const headerChanged = headerSignature(header) !== savedHeaderSigRef.current;
    if (headerChanged) {
      const emailError = buyerEmailError(header.buyerEmail);
      setBuyerEmailMessage(emailError);
      if (emailError) {
        setTab(RFQ_DETAIL_TABS.DETAILS);
        toast.error(emailError);
        return false;
      }
    }
    const selectedId = Number(assignUserId);
    const nextAssignedId =
      assignUserId && Number.isInteger(selectedId) && selectedId >= 1
        ? selectedId
        : null;
    const assignChanged =
      canAssign && nextAssignedId !== (rfq?.assignedUserId ?? null);
    const lineChanges = prepared.filter((row) => {
      if (row.id === null) return true;
      return (
        lineSignature(row.payload, extraKeys) !==
        savedLineSigsRef.current.get(row.id)
      );
    });

    if (rfq && rfqAssigneeRequired(rfq.status) && nextAssignedId === null) {
      toast.error("Select another user before saving.");
      return false;
    }

    // Unsaved supplier ticks, one request per supplier and tick state.
    const tickGroups = new Map<
      string,
      { supplierId: number; selected: boolean; lineItemIds: number[] }
    >();
    Object.entries(tickEdits).forEach(([editKey, status]) => {
      const [lineId, supplierId] = editKey.split(":").map(Number);
      const line = lines.find((entry) => Number(entry.id) === lineId);
      if (!line?.isActive || !lineId || !supplierId) return;
      const selected = status === SUPPLIER_MATCH_STATUSES.SELECTED;
      const groupKey = `${supplierId}:${selected}`;
      const group = tickGroups.get(groupKey) ?? {
        supplierId,
        selected,
        lineItemIds: [],
      };
      group.lineItemIds.push(lineId);
      tickGroups.set(groupKey, group);
    });

    if (
      !headerChanged &&
      !assignChanged &&
      lineChanges.length === 0 &&
      tickGroups.size === 0
    ) {
      if (!quiet) toast.success("No changes to save.");
      return true;
    }

    const openIds = new Set(
      lines.flatMap((line) => (line.open && line.id !== null ? [line.id] : [])),
    );

    setSaving(true);
    try {
      if (headerChanged) {
        await updateRfq(rfqId, header);
      }
      if (assignChanged) {
        await assignRfq(rfqId, nextAssignedId);
      }
      for (const row of lineChanges) {
        if (row.id) await updateLineItem(rfqId, row.id, row.payload);
        else if (!lineItemsLocked) await createLineItem(rfqId, row.payload);
      }
      for (const group of tickGroups.values()) {
        await setSupplierSelection(rfqId, group);
      }
      setTickEdits({});
      savedRef.current = true;
      pendingIdsRef.current.clear();
      pendingDocIdsRef.current.clear();
      await load(true);
      setLines((current) =>
        current.map((line) =>
          line.id !== null && openIds.has(line.id)
            ? { ...line, open: true }
            : line,
        ),
      );
      toast.success("Saved.");
      return true;
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to save RFQ.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onSetOutcome = async (status: RfqOutcome) => {
    setDeleting(true);
    try {
      await setRfqOutcome(rfqId, status);
      toast.success(
        status === RFQ_STATUSES.COMPLETED ? "RFQ completed." : "RFQ closed.",
      );
      // Back to the list the RFQ was opened from; it reloads on mount.
      const from =
        locationState &&
        typeof locationState === "object" &&
        "from" in locationState
          ? String((locationState as { from: unknown }).from)
          : "";
      navigate(backPathForPath(pathname, from, user?.role) ?? PATHS.RFQ_MINE);
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : status === RFQ_STATUSES.COMPLETED
            ? "Unable to complete RFQ."
            : "Unable to close RFQ.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const addLine = () => {
    if (lineItemsLocked) return;
    setLineSearch("");
    setLines((current) => {
      const next = [
        ...current.map((line) => ({ ...line, open: false })),
        newDraftLine(current.length),
      ];
      setLinePage(Math.max(1, Math.ceil(next.length / linePageSize)));
      return next;
    });
  };

  /** Starts product + supplier matching; true when it started. */
  const runMatching = async (): Promise<boolean> => {
    setStartingMatch(true);
    try {
      const detail = await startProductMatching(rfqId);
      applyPolledDetail(detail);
      toast.success("Supplier matching started.");
      return true;
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.code === API_ERROR_CODES.REQUIRED_FIELDS_MISSING
      ) {
        showMissingFields(err);
        return false;
      }
      if (
        err instanceof ApiError &&
        err.code === API_ERROR_CODES.REQUIRED_FIELDS_UNVERIFIED
      ) {
        setTab(RFQ_DETAIL_TABS.REVIEW);
      }
      toast.error(
        err instanceof ApiError ? err.message : "Unable to start matching.",
      );
      return false;
    } finally {
      setStartingMatch(false);
    }
  };

  const startMatching = async () => {
    if (!canStartMatching) return;
    await runMatching();
  };

  /** Opening a tab always starts from every line, not a leftover filter. */
  const switchTab = (next: string) => {
    setProgressFilter(LINE_PROGRESS_FILTERS.ALL);
    setSupplierPage(1);
    setTab(next);
  };

  /**
   * Guided flow: saves pending changes, then moves to the next step. Leaving
   * Spec review starts supplier matching the first time.
   */
  const goNext = async () => {
    const next = NEXT_STEP[tab];
    if (!next) return;
    setAdvancing(true);
    try {
      if (!finished && !(await saveHeader({ quiet: true }))) return;
      if (
        tab === RFQ_DETAIL_TABS.REVIEW &&
        !matchingCompleted &&
        !matchingRunning &&
        !(await runMatching())
      ) {
        return;
      }
      switchTab(next);
    } finally {
      setAdvancing(false);
    }
  };

  const showMissingFields = (err: ApiError) => {
    const missingLines =
      (err.details as { lines?: MissingFieldsLine[] } | undefined)?.lines ?? [];
    const missingById = new Map(
      missingLines.map((line) => [line.lineItemId, line.missing]),
    );
    setLines((current) =>
      current.map((line) =>
        line.id !== null && missingById.has(line.id)
          ? { ...line, missingRequiredFields: missingById.get(line.id) ?? [] }
          : line,
      ),
    );
    const shown = missingLines.slice(0, MISSING_FIELDS_TOAST_LINES);
    toast.error(err.message, {
      duration: LONG_TOAST_DURATION_MS,
      description:
        missingLines.length > 0 ? (
          <ul className="mt-1 space-y-0.5">
            {shown.map((line) => (
              <li key={line.lineItemId}>
                Item {line.customerItemNumber || line.lineItemId}:{" "}
                {line.missing.join(", ")}
              </li>
            ))}
            {missingLines.length > shown.length ? (
              <li>+{missingLines.length - shown.length} more on Line items</li>
            ) : null}
          </ul>
        ) : undefined,
    });
  };

  const changeTemplate = async (templateId: number, reextract = false) => {
    if (!reextract && templateId === rfq?.templateId) return;
    setTemplateSaving(true);
    try {
      const detail = await chooseRfqTemplate(rfqId, templateId, reextract);
      applyPolledDetail(detail);
      rememberSavedLines(detail);
      setPendingTemplateId(null);
      toast.success(
        reextract
          ? "RFQ template changed. Documents are being extracted again."
          : "RFQ template changed.",
      );
    } catch (err) {
      if (
        !reextract &&
        err instanceof ApiError &&
        err.code === API_ERROR_CODES.TEMPLATE_CHANGE_NEEDS_REEXTRACT
      ) {
        setPendingTemplateId(templateId);
        setConfirm("template");
        return;
      }
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to change the template.",
      );
    } finally {
      setTemplateSaving(false);
    }
  };

  const setLineActive = async (
    key: string,
    isActive: boolean,
    reason?: DeactivateReason,
  ) => {
    const target = lines.find((line) => line.key === key);
    if (!target?.id || activeBusyKey) return;
    setActiveBusyKey(key);
    try {
      const detail = await setLineItemActive(
        rfqId,
        target.id,
        isActive,
        reason,
      );
      applyLineStates(detail);
      toast.success(
        isActive ? "Line item set active." : "Line item set inactive.",
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to update line item.",
      );
    } finally {
      setActiveBusyKey(null);
    }
  };

  const openPreview = async () => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    try {
      setPreviews(await previewSupplierEnquiries(rfqId));
    } catch (err) {
      setPreviewOpen(false);
      toast.error(
        err instanceof ApiError ? err.message : "Unable to load the preview.",
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleLine = (key: string) => {
    setLines((current) => {
      const opening = !current.find((line) => line.key === key)?.open;
      return current.map((line) => ({
        ...line,
        open: opening && line.key === key,
      }));
    });
  };

  const changeLine = (key: string, value: RfqLineItemInput) => {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...value } : line)),
    );
  };

  const confirmMatch = async (key: string, optionIndex: number) => {
    const target = lines.find((line) => line.key === key);
    if (!target?.id || confirmingMatchKey) return;
    const matchKey = `${key}:${optionIndex}`;
    setConfirmingMatchKey(matchKey);
    try {
      const updated = await confirmLineProductMatch(
        rfqId,
        Number(target.id),
        optionIndex,
      );
      setLines((current) =>
        current.map((line) =>
          line.key === key
            ? {
                ...line,
                productMatches: updated.productMatches ?? [],
                supplierMatches: updated.supplierMatches ?? [],
              }
            : line,
        ),
      );
      void loadSourcing();
      toast.success("Catalog product confirmed.");
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to confirm catalog product.",
      );
    } finally {
      setConfirmingMatchKey(null);
    }
  };

  const applyLineMatches = (key: string, updated: RfqLineItem) => {
    setLines((current) =>
      current.map((line) =>
        line.key === key
          ? {
              ...line,
              productMatches: updated.productMatches ?? line.productMatches,
              supplierMatches: updated.supplierMatches ?? [],
            }
          : line,
      ),
    );
  };

  /**
   * Ticks or unticks one supplier on some lines, locally only; Save sends it.
   * An edit that brings a line back to its saved state is dropped.
   */
  const setSupplierItems = (
    supplierId: number,
    keys: string[],
    selected: boolean,
  ) => {
    const status = selected
      ? SUPPLIER_MATCH_STATUSES.SELECTED
      : SUPPLIER_MATCH_STATUSES.UNSELECTED;
    setTickEdits((current) => {
      const next = { ...current };
      keys.forEach((key) => {
        const line = lines.find((entry) => entry.key === key);
        const saved = line?.supplierMatches.find(
          (match) => match.supplierId === supplierId,
        );
        if (!line?.id || !saved) return;
        const editKey = `${line.id}:${supplierId}`;
        if (saved.matchStatus === status) delete next[editKey];
        else next[editKey] = status;
      });
      return next;
    });
  };

  /** Suppliers tab checkbox: flips the shown tick, locally only. */
  const toggleSupplier = (key: string, supplierId: number) => {
    const line = viewLines.find((entry) => entry.key === key);
    const shown = line?.supplierMatches.find(
      (match) => match.supplierId === supplierId,
    );
    if (!shown) return;
    setSupplierItems(
      supplierId,
      [key],
      shown.matchStatus !== SUPPLIER_MATCH_STATUSES.SELECTED,
    );
  };

  const addSupplierToLine = async (key: string) => {
    const target = lines.find((line) => line.key === key);
    const supplierId = Number(addSupplierByLine[key] ?? "");
    if (!target?.id || !Number.isInteger(supplierId) || supplierId <= 0) return;
    setAddingSupplierKey(key);
    try {
      const updated = await addLineSupplierMatch(
        rfqId,
        Number(target.id),
        supplierId,
      );
      applyLineMatches(key, updated);
      setAddSupplierByLine((current) => ({ ...current, [key]: "" }));
      applyPolledDetail(await getRfq(rfqId));
      toast.success("Supplier added.");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to add supplier.",
      );
    } finally {
      setAddingSupplierKey(null);
    }
  };

  /** Admin: creates a supplier from a line, ticked on it and linked to its product. */
  const createSupplierForLine = async (key: string, input: SupplierInput) => {
    const target = lines.find((line) => line.key === key);
    if (!target?.id) return;
    setAddingSupplierKey(key);
    try {
      const { supplier, lineItem } = await createLineSupplier(
        rfqId,
        Number(target.id),
        input,
      );
      applyLineMatches(key, lineItem);
      setSupplierOptions((current) =>
        [...current, supplier].sort((left, right) =>
          left.name.localeCompare(right.name),
        ),
      );
      setAddSupplierByLine((current) => ({ ...current, [key]: "" }));
      applyPolledDetail(await getRfq(rfqId));
      toast.success(`${supplier.name} created and added.`);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to create supplier.",
      );
    } finally {
      setAddingSupplierKey(null);
    }
  };


  const applyDocument = (document: RfqDocument) => {
    setRfq((current) =>
      current
        ? {
            ...current,
            documents: mergeIncomingDocuments(current.documents ?? [], [
              document,
            ]),
          }
        : current,
    );
  };

  const onUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (documentsLocked) {
      toast.error("Documents cannot be changed after matching has started.");
      return;
    }
    if (!canExtract) {
      toast.error(extractBlockedMessage);
      return;
    }
    if (!file || uploading) {
      if (!file) toast.error("Choose a file.");
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadRfqDocument(rfqId, file);
      setFile(null);
      setFileInputKey((key) => key + 1);
      setUploadOpen(false);
      applyDocument(uploaded);
      toast.success("Document uploaded. Extraction is running.");
      if (uploaded.duplicateOfDocumentId) {
        toast.info(
          "This file was already uploaded. Its older lines will be replaced when extraction finishes.",
        );
      }
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to upload document.",
      );
    } finally {
      setUploading(false);
    }
  };

  const onExtractEmail = async (text: string) => {
    if (documentsLocked) {
      toast.error("Documents cannot be changed after matching has started.");
      return;
    }
    if (!canExtract || extractingEmail) return;
    setExtractingEmail(true);
    try {
      const uploaded = await extractRfqEmailBody(rfqId, text);
      setFile(null);
      setFileInputKey((key) => key + 1);
      setUploadOpen(false);
      applyDocument(uploaded);
      toast.success("Email saved. Extraction is running.");
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to extract the email body.",
      );
    } finally {
      setExtractingEmail(false);
    }
  };

  const onRemoveDocument = async () => {
    if (documentsLocked) {
      toast.error("Documents cannot be changed after matching has started.");
      return;
    }
    if (!documentToDelete) return;
    setDeleting(true);
    try {
      const removed = await deleteRfqDocument(rfqId, documentToDelete);
      pendingDocIdsRef.current.delete(documentToDelete);
      toast.success(
        removed.deletedLineCount
          ? `Document removed. ${removed.deletedLineCount} extracted line ${
              removed.deletedLineCount === 1 ? "item" : "items"
            } deleted.`
          : "Document removed.",
      );
      setDocumentToDelete(null);
      await load();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to remove document.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const onExtractDocument = async (docId: number) => {
    setStartingExtractionId(docId);
    try {
      applyPolledDetail(await extractRfqDocument(rfqId, docId));
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to start extraction.",
      );
    } finally {
      setStartingExtractionId(null);
    }
  };

  const onGroupUpload = async (files: File[]) => {
    if (documentsLocked) {
      toast.error("Documents cannot be changed after matching has started.");
      return;
    }
    if (!canExtract) {
      toast.error(extractBlockedMessage);
      return;
    }
    if (files.length < 2 || uploadingGroup) {
      if (files.length < 2) toast.error("Select at least 2 files.");
      return;
    }
    setUploadingGroup(true);
    try {
      const uploaded = await uploadRfqDocumentGroup(rfqId, files);
      setGroupUploadOpen(false);
      for (const doc of uploaded) {
        applyDocument(doc);
      }
      toast.success(
        `${uploaded.length} documents uploaded as a group. Extraction is running.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to upload document group.",
      );
    } finally {
      setUploadingGroup(false);
    }
  };

  const onRemoveDocumentGroup = async () => {
    if (documentsLocked) {
      toast.error("Documents cannot be changed after matching has started.");
      return;
    }
    if (!groupToDelete) return;
    setDeleting(true);
    try {
      const result = await deleteRfqDocumentGroup(rfqId, groupToDelete);
      toast.success(
        result.deletedLineCount
          ? `${result.deletedDocCount} documents removed. ${result.deletedLineCount} extracted line ${
              result.deletedLineCount === 1 ? "item" : "items"
            } deleted.`
          : `${result.deletedDocCount} documents removed.`,
      );
      setGroupToDelete(null);
      await load();
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to remove document group.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const documentDeleteCount =
    (rfq?.documents ?? []).find((doc) => doc.id === documentToDelete)
      ?.extractedLineCount ?? 0;
  const documentDeleteMessage =
    documentDeleteCount > 0
      ? `This removes the file from the ticket and deletes ${documentDeleteCount} line item${
          documentDeleteCount === 1 ? "" : "s"
        } extracted from this document.`
      : "This removes the file from the ticket.";
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
        {loading ? <FormSkeleton fields={8} /> : null}
        <PageStatus error={error} />
        {rfq && !loading ? (
          <>
            <PageActions>
              {tab === RFQ_DETAIL_TABS.DOCS && documentsReady ? (
                <Input
                  className="min-w-[16rem] w-full max-w-md sm:w-[22rem] sm:flex-none"
                  value={docSearch}
                  onChange={(event) => setDocSearch(event.target.value)}
                  placeholder="Search file name"
                />
              ) : null}
              {tab === RFQ_DETAIL_TABS.ENQUIRIES && enquiriesReady ? (
                <Input
                  className="min-w-[16rem] w-full max-w-md sm:w-[22rem] sm:flex-none"
                  value={enquirySearch}
                  onChange={(event) => setEnquirySearch(event.target.value)}
                  placeholder="Search supplier, Line No. or Product Name"
                />
              ) : null}
              {(tab === RFQ_DETAIL_TABS.LINES && lineItemsReady) ||
              (tab === RFQ_DETAIL_TABS.SUPPLIERS && suppliersReady) ? (
                <Input
                  className="min-w-[16rem] w-full max-w-md sm:w-[22rem] sm:flex-none"
                  value={lineSearch}
                  onChange={(event) => {
                    setLineSearch(event.target.value);
                    setLinePage(1);
                    setSupplierPage(1);
                  }}
                  placeholder={
                    tab === RFQ_DETAIL_TABS.SUPPLIERS
                      ? "Search item, product, or supplier"
                      : "Search Line No. or Product Name"
                  }
                />
              ) : null}
              {tab === RFQ_DETAIL_TABS.SUPPLIERS &&
              suppliersReady &&
              trackedLines.length > 0 ? (
                <Select
                  value={progressFilter}
                  onValueChange={(next) => {
                    setProgressFilter(next as LineProgressFilter);
                    setSupplierPage(1);
                  }}
                >
                  <SelectTrigger
                    className="w-[15rem]"
                    aria-label="Filter by enquiry status"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(
                      Object.keys(
                        LINE_PROGRESS_FILTER_LABELS,
                      ) as LineProgressFilter[]
                    ).map((value) => (
                      <SelectItem key={value} value={value}>
                        {LINE_PROGRESS_FILTER_LABELS[value]} (
                        {progressCount(lineStateCounts, value)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              {tab === RFQ_DETAIL_TABS.LINES && lineItemsReady ? (
                <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                  <Checkbox
                    checked={showInactive}
                    aria-label="Show inactive line items"
                    onCheckedChange={(show) => {
                      setShowInactive(show);
                      setLinePage(1);
                    }}
                  />
                  Inactive ({inactiveLineCount})
                </label>
              ) : null}
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                {canAssign && !finished ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving || deleting}
                      onClick={() => setConfirm("close")}
                    >
                      Close
                    </Button>
                    {rfq.status === RFQ_STATUSES.QUOTE_SUBMITTED ? (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={saving || deleting}
                        onClick={() => setConfirm("complete")}
                      >
                        Complete
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {tab === RFQ_DETAIL_TABS.LINES ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={lineItemsLocked}
                    onClick={addLine}
                  >
                    Add line item
                  </Button>
                ) : null}
                {tab === RFQ_DETAIL_TABS.DOCS &&
                documentsReady &&
                !documentsLocked ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!canExtract}
                      onClick={() => setGroupUploadOpen(true)}
                    >
                      Upload group
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary"
                      disabled={!canExtract}
                      onClick={() => setUploadOpen(true)}
                    >
                      Add document
                    </Button>
                  </>
                ) : null}
                {tab === RFQ_DETAIL_TABS.SUPPLIERS && !matchingCompleted ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!canStartMatching}
                    aria-busy={matchingRunning || startingMatch}
                    onClick={() => void startMatching()}
                  >
                    {matchingRunning || startingMatch ? (
                      <Loader2 className="animate-spin" />
                    ) : null}
                    {matchingRunning || startingMatch
                      ? "Matching…"
                      : "Start Supplier Matching"}
                  </Button>
                ) : null}
                {tab === RFQ_DETAIL_TABS.ENQUIRIES && enquiriesReady ? (
                  (rfq.enquiries ?? []).length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={previewLoading}
                      onClick={() => void openPreview()}
                    >
                      Preview
                    </Button>
                  ) : null
                ) : null}
                {finished ? null : (
                  <Button
                    type="button"
                    variant={nextTab ? "outline" : "default"}
                    disabled={saving || deleting || advancing || !tabHasChanges}
                    title={tabHasChanges ? undefined : "No changes to save"}
                    onClick={() => setConfirm("save")}
                  >
                    {saving && !advancing ? "Saving…" : "Save"}
                  </Button>
                )}
                {nextTab ? (
                  <Button
                    type="button"
                    disabled={
                      Boolean(nextBlockedReason) ||
                      advancing ||
                      saving ||
                      deleting ||
                      startingMatch
                    }
                    title={nextBlockedReason || undefined}
                    onClick={() => void goNext()}
                  >
                    {advancing ? <Loader2 className="animate-spin" /> : null}
                    {nextLabel}
                    {advancing ? null : <ArrowRight />}
                  </Button>
                ) : null}
              </div>
            </PageActions>
            <Tabs value={tab} items={detailTabItems} onChange={switchTab} />
            <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <CardContent className="flex min-h-0 flex-1 flex-col p-0">
                {/* relative: hidden labels (sr-only) stay inside this scroll area. */}
                <div className="relative min-h-0 flex-1 overflow-auto p-2">
                  {tab === RFQ_DETAIL_TABS.DETAILS ? (
                    <RfqDetailsTab
                      rfq={rfq}
                      header={header}
                      canAssign={canAssign}
                      assignLocked={finished}
                      users={users}
                      assignUserId={assignUserId}
                      templates={templates}
                      templateLocked={templateLocked}
                      templateSaving={templateSaving}
                      buyerEmailError={buyerEmailMessage}
                      onHeaderChange={(patch) => {
                        if ("buyerEmail" in patch) setBuyerEmailMessage("");
                        setHeader((current) => ({ ...current, ...patch }));
                      }}
                      onAssignUserIdChange={setAssignUserId}
                      onTemplateChange={(templateId) =>
                        void changeTemplate(templateId)
                      }
                      onSubmit={() => setConfirm("save")}
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.LINES ? (
                    <RfqLineItemsPanel
                      extracting={extracting}
                      rfqStatus={rfq.status}
                      lineItemsReady={lineItemsReady}
                      lines={lines}
                      pagedLines={pagedLines}
                      extraFieldDefs={extraFieldDefs}
                      showInactive={showInactive}
                      canChangeActive={!finished}
                      activeBusyKey={activeBusyKey}
                      saving={saving}
                      onToggle={toggleLine}
                      onChange={changeLine}
                      onSetActive={(key, isActive, reason) =>
                        void setLineActive(key, isActive, reason)
                      }
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.REVIEW ? (
                    <SpecReviewTab
                      rfqId={rfqId}
                      extracting={extractionOpen}
                      unsavedChanges={linesDirty || headerDirty}
                      onValueChanged={() => void load(true)}
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.DOCS ? (
                    <RfqDocumentsTab
                      sources={rfq.sources ?? []}
                      startingExtractionId={startingExtractionId}
                      onExtract={(docId) => void onExtractDocument(docId)}
                      onDownloadEmail={(source) =>
                        void downloadSourceEmail(rfqId, source.id).catch(() =>
                          toast.error("Unable to download the email."),
                        )
                      }
                      documents={filteredDocuments}
                      lineItems={rfq.lineItems ?? []}
                      documentQuery={docQuery}
                      documentsReady={documentsReady}
                      documentsLocked={documentsLocked}
                      canExtract={canExtract}
                      uploadOpen={uploadOpen}
                      groupUploadOpen={groupUploadOpen}
                      fileInputKey={fileInputKey}
                      uploading={uploading}
                      uploadingGroup={uploadingGroup}
                      extractingEmail={extractingEmail}
                      deleting={deleting}
                      onUpload={(event) => void onUpload(event)}
                      onUploadClose={() => {
                        setFile(null);
                        setFileInputKey((key) => key + 1);
                        setUploadOpen(false);
                      }}
                      onGroupUpload={(files) => void onGroupUpload(files)}
                      onGroupUploadClose={() => setGroupUploadOpen(false)}
                      onExtractEmail={(text) => void onExtractEmail(text)}
                      onFileChange={setFile}
                      onDownload={(doc) =>
                        void downloadRfqDocument(rfqId, doc.id, doc.fileName)
                      }
                      onRequestDelete={(docId) => {
                        setDocumentToDelete(docId);
                        setConfirm("document");
                      }}
                      onRequestDeleteGroup={(groupId) => {
                        setGroupToDelete(groupId);
                        setConfirm("group");
                      }}
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.SUPPLIERS &&
                  suppliersReady &&
                  sourcing ? (
                    <ShortlistPanel
                      sourcing={sourcing}
                      unsaved={tickEditCount > 0}
                      busy={sourcingBusy}
                      finished={!canSelectSuppliers}
                      onSubmit={() =>
                        void runSourcing(
                          () => submitShortlist(rfqId),
                          "Shortlist sent to the approver.",
                        )
                      }
                      onChanged={() => void reloadSourcing()}
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.SUPPLIERS ? (
                    <UnifiedSuppliersPanel
                      sourcing={sourcing}
                      sourcingBusy={sourcingBusy}
                      onRequestException={(lineItemId, supplierId, reason) =>
                        runSourcing(
                          () =>
                            requestSupplierException(rfqId, {
                              lineItemId,
                              supplierId,
                              reason,
                            }),
                          "Exception sent to the approver.",
                        )
                      }
                      onSourcingChanged={() => void reloadSourcing()}
                      lines={pagedSupplierLines.items}
                      coverageLines={filteredSupplierLines}
                      suppliers={supplierOptions}
                      canSelect={canSelectSuppliers}
                      selectingKey={null}
                      addingKey={addingSupplierKey}
                      confirmingMatchKey={confirmingMatchKey}
                      selectedSupplierByLine={addSupplierByLine}
                      matchingRunning={matchingRunning}
                      matchingCompleted={matchingCompleted}
                      onSelectSupplier={(key, supplierId) =>
                        void toggleSupplier(key, supplierId)
                      }
                      onAddSupplier={(key) => void addSupplierToLine(key)}
                      onChangeAddSupplier={(key, supplierId) =>
                        setAddSupplierByLine((current) => ({
                          ...current,
                          [key]: supplierId,
                        }))
                      }
                      onConfirmCatalog={(key, optionIndex) =>
                        void confirmMatch(key, optionIndex)
                      }
                      canCreateSupplier={!finished}
                      onCreateSupplier={(key, input) =>
                        void createSupplierForLine(key, input)
                      }
                      enquiryStateFor={enquiryStateFor}
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.ENQUIRIES &&
                  enquiriesReady &&
                  !finished &&
                  sourcing ? (
                    <EnquirySteps
                      rfqId={rfqId}
                      sourcing={sourcing}
                      unsaved={tickEditCount > 0}
                      editing={editingTerms}
                      onEdit={setEditingTerms}
                      onChanged={reloadSourcing}
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.QUOTES ? (
                    <QuotesTab
                      rfqId={rfqId}
                      name={rfq.internalId}
                      finished={finished}
                      onChanged={() => void load(true)}
                    />
                  ) : null}
                  {tab === RFQ_DETAIL_TABS.ENQUIRIES ? (
                    <RfqEnquiriesTab
                      matchingRunning={matchingRunning}
                      matchingCompleted={matchingCompleted}
                      enquiriesReady={enquiriesReady}
                      enquiries={rfq.enquiries ?? []}
                      lines={viewLines}
                      query={enquirySearch.trim().toLowerCase()}
                      states={sourcing?.enquiries ?? []}
                      onSetItems={setSupplierItems}
                      onEditTerms={(enquiryId) => setEditingTerms([enquiryId])}
                      onChanged={() => void reloadSourcing()}
                    />
                  ) : null}
                </div>
              </CardContent>
            </Card>
            {showLinePagination ? (
              <TablePagination
                page={pagedLines.page}
                pageSize={linePageSize}
                total={pagedLines.total}
                onPageChange={setLinePage}
                onPageSizeChange={(next) => {
                  setLinePageSize(next);
                  setLinePage(1);
                }}
              />
            ) : null}
            {showSupplierPagination ? (
              <TablePagination
                page={pagedSupplierLines.page}
                pageSize={supplierPageSize}
                total={pagedSupplierLines.total}
                onPageChange={setSupplierPage}
                onPageSizeChange={(next) => {
                  setSupplierPageSize(next);
                  setSupplierPage(1);
                }}
              />
            ) : null}
          </>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirm === "save"}
        title="Save changes?"
        description={
          tab === RFQ_DETAIL_TABS.LINES
            ? "Your edits to the line items will be saved."
            : tab === RFQ_DETAIL_TABS.SUPPLIERS ||
                tab === RFQ_DETAIL_TABS.ENQUIRIES
              ? "Your supplier selections will be saved. A changed shortlist needs approval again."
              : "Your changes to the RFQ details will be saved."
        }
        confirmLabel="Save"
        pending={saving}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void saveHeader();
        }}
      />
      <ConfirmDialog
        open={confirm === "complete"}
        title="Complete RFQ?"
        description="This marks the RFQ completed. All processing is done."
        confirmLabel="Complete"
        pending={deleting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void onSetOutcome(RFQ_STATUSES.COMPLETED);
        }}
      />
      <ConfirmDialog
        open={confirm === "close"}
        title="Close RFQ?"
        description="This closes the RFQ without completing the process. It is not a valid finished RFQ."
        confirmLabel="Close"
        pending={deleting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void onSetOutcome(RFQ_STATUSES.CLOSED);
        }}
      />
      <ConfirmDialog
        open={confirm === "document"}
        title="Remove document?"
        description={documentDeleteMessage}
        confirmLabel="Remove"
        destructive
        pending={deleting}
        onCancel={() => {
          setConfirm(null);
          setDocumentToDelete(null);
        }}
        onConfirm={() => {
          setConfirm(null);
          void onRemoveDocument();
        }}
      />
      <ConfirmDialog
        open={confirm === "group"}
        title="Remove document group?"
        description="This removes all documents in the group and deletes any extracted line items."
        confirmLabel="Remove group"
        destructive
        pending={deleting}
        onCancel={() => {
          setConfirm(null);
          setGroupToDelete(null);
        }}
        onConfirm={() => {
          setConfirm(null);
          void onRemoveDocumentGroup();
        }}
      />
      <ConfirmDialog
        open={confirm === "template"}
        title="Change RFQ template?"
        description="Re-extract all documents with the new RFQ template? This replaces the extracted lines and uses AI tokens."
        confirmLabel="Re-extract"
        destructive
        pending={templateSaving}
        onCancel={() => {
          setConfirm(null);
          setPendingTemplateId(null);
        }}
        onConfirm={() => {
          setConfirm(null);
          if (pendingTemplateId !== null) {
            void changeTemplate(pendingTemplateId, true);
          }
        }}
      />
      <EnquiryPreviewDialog
        open={previewOpen}
        loading={previewLoading}
        previews={previews}
        onClose={() => setPreviewOpen(false)}
      />
    </>
  );
};
