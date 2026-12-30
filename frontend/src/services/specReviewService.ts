import { apiRequest } from "@/services/client";
import type { FieldRef, SpecReview } from "@/types/evidence";

const path = (rfqId: string) => `/rfqs/${rfqId}/spec-review`;

export const getSpecReview = (rfqId: string) =>
  apiRequest<SpecReview>(path(rfqId));

/** `value` is what the user saw; the server refuses it if it has changed. */
export const verifyFields = (
  rfqId: string,
  fields: (FieldRef & { value: string })[],
) =>
  apiRequest<SpecReview>(`${path(rfqId)}/verify`, {
    method: "POST",
    body: { fields },
  });

export const correctField = (rfqId: string, ref: FieldRef, value: unknown) =>
  apiRequest<SpecReview>(`${path(rfqId)}/correct`, {
    method: "POST",
    body: { ...ref, value },
  });

export const requestFieldException = (rfqId: string, ref: FieldRef, reason: string) =>
  apiRequest<SpecReview>(`/rfqs/${rfqId}/exceptions/field`, {
    method: "POST",
    body: { ...ref, reason },
  });

export const requestClarification = (
  rfqId: string,
  ref: FieldRef,
  note: string,
) =>
  apiRequest<SpecReview>(`${path(rfqId)}/clarification`, {
    method: "POST",
    body: { ...ref, note },
  });
