import { FIELD_LEVELS } from "@/constants/templates";
import { apiRequest } from "@/services/client";
import type {
  FieldCatalogEntry,
  FieldLevel,
  FieldSuggestions,
  LineItemTemplate,
  TemplateInput,
} from "@/types/templates";

/** Admin only. Reads a sample RFQ and suggests fields; the file is not kept. */
export const suggestTemplateFields = (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return apiRequest<FieldSuggestions>("/templates/suggest-fields", {
    method: "POST",
    body,
  });
};

/** LINE: fields a template can use. RFQ: header fields read from documents. */
export const listFieldCatalog = (level: FieldLevel = FIELD_LEVELS.LINE) =>
  apiRequest<FieldCatalogEntry[]>(
    `/templates/field-catalog${
      level === FIELD_LEVELS.RFQ ? `?level=${FIELD_LEVELS.RFQ}` : ""
    }`,
  );

export const listTemplates = (includeInactive = false) =>
  apiRequest<LineItemTemplate[]>(
    `/templates${includeInactive ? "?includeInactive=true" : ""}`,
  );

export const getTemplate = (templateId: string | number) =>
  apiRequest<LineItemTemplate>(`/templates/${templateId}`);

/** Admin only. Default fields are added automatically by the server. */
export const createTemplate = (input: TemplateInput) =>
  apiRequest<LineItemTemplate>("/templates", { method: "POST", body: input });

export const updateTemplate = (templateId: string | number, input: TemplateInput) =>
  apiRequest<LineItemTemplate>(`/templates/${templateId}`, {
    method: "PUT",
    body: input,
  });

/** Admin only. Turning one on turns off the previous primary template. */
export const setTemplatePrimary = (
  templateId: string | number,
  isPrimary: boolean,
) =>
  apiRequest<LineItemTemplate>(`/templates/${templateId}/primary`, {
    method: "PATCH",
    body: { isPrimary },
  });

/** Deactivates (RFQs keep their copy). The Default template cannot be deactivated. */
export const deactivateTemplate = (templateId: string | number) =>
  apiRequest<void>(`/templates/${templateId}`, { method: "DELETE" });
