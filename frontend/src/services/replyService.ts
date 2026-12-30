import { apiDownload, apiRequest } from "@/services/client";
import type { ReplyAttachment, TriageItem } from "@/types/approvals";
import type { ListResponse } from "@/types/rfq";

export const listTriage = () =>
  apiRequest<ListResponse<TriageItem>>("/replies/triage");

export const linkReply = (id: number, enquiryId: number) =>
  apiRequest<void>(`/replies/triage/${id}/link`, {
    method: "POST",
    body: { enquiryId },
  });

export const dismissReply = (id: number, reason: string) =>
  apiRequest<void>(`/replies/triage/${id}/dismiss`, {
    method: "POST",
    body: { reason },
  });

export const downloadReplyFile = (file: ReplyAttachment) =>
  apiDownload(`/replies/attachments/${file.id}/download`, file.fileName);
