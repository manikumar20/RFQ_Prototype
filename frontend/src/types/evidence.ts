import type { ApprovalTask } from "@/types/approvals";
import type { FieldDataType } from "@/types/templates";

export type EvidenceOrigin = "AI" | "RULE" | "SYSTEM" | "MANUAL" | "UNKNOWN";

export type EvidenceStatus =
  | "UNVERIFIED"
  | "VERIFIED"
  | "CORRECTED"
  | "EXCEPTION";

/** Whether the value was found in the text it is said to come from. */
export type SourceCheck = "FOUND" | "NOT_FOUND" | "UNCHECKED";

export type FieldEvidence = {
  origin: EvidenceOrigin;
  extractedValue: string | null;
  documentId: number | null;
  documentName: string;
  documentVersion: number | null;
  page: number | null;
  location: string;
  span: string | null;
  sourceCheck: SourceCheck;
  confidence: number | null;
  verifiedByName: string;
  correctedByName: string;
};

export type SpecReviewField = {
  key: string;
  label: string;
  dataType: FieldDataType;
  required: boolean;
  /** Null when it was not found. List values have one entry per line. */
  value: string | null;
  status: EvidenceStatus;
  evidence: FieldEvidence | null;
  clarification: { note: string; createdByName: string } | null;
  /** Latest request to go on without this mandatory field. */
  exception: ApprovalTask | null;
};

export type SpecReviewLine = {
  lineItemId: number;
  customerItemNumber: string;
  description: string;
  fields: SpecReviewField[];
  problems: string[];
};

export type SpecReview = {
  editable: boolean;
  readyForSourcing: boolean;
  header: SpecReviewField[];
  lines: SpecReviewLine[];
};

/** A header field (lineItemId null) or a field on one line. */
export type FieldRef = { lineItemId: number | null; key: string };
