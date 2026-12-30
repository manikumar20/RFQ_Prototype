import { HTTP_STATUS } from "@/constants/api";
import { PATHS } from "@/constants/paths";
import { env } from "@/config/env";
import type { ApiErrorBody } from "@/types/api";
import { clearSession, getAccessToken } from "@/auth/session";

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const parseApiError = (data: ApiErrorBody | null, fallback: string) => {
  if (!data) return fallback;
  if (data.error?.message) return data.error.message;
  if (data.message) return data.message;
  const issue = data.error?.details?.issues?.[0]?.message;
  if (issue) return issue;
  return fallback;
};

type RequestOptions = {
  method?: string;
  body?: unknown;
  skipAuthRedirect?: boolean;
};

const requestHeaders = (body: unknown) => {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (body !== undefined && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
};

const requestBody = (body: unknown) => {
  if (body === undefined) return undefined;
  if (body instanceof FormData) return body;
  return JSON.stringify(body);
};

export const apiRequest = async <T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> => {
  const response = await fetch(`${env.apiUrl}/api${path}`, {
    method: options.method ?? "GET",
    headers: requestHeaders(options.body),
    body: requestBody(options.body),
    cache: "no-store",
  });

  if (response.status === HTTP_STATUS.NO_CONTENT) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => null)) as
    | (T & ApiErrorBody)
    | null;

  if (!response.ok) {
    if (
      response.status === HTTP_STATUS.UNAUTHORIZED &&
      !options.skipAuthRedirect
    ) {
      clearSession();
      if (window.location.pathname !== PATHS.LOGIN) {
        window.location.assign(PATHS.LOGIN);
      }
    }

    throw new ApiError(
      parseApiError(data, "Request failed"),
      response.status,
      data?.error?.code,
      data?.error?.details,
    );
  }

  return data as T;
};

const fetchFile = async (path: string) => {
  const token = getAccessToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${env.apiUrl}/api${path}`, { headers });

  if (!response.ok) {
    if (response.status === HTTP_STATUS.UNAUTHORIZED) {
      clearSession();
      if (window.location.pathname !== PATHS.LOGIN) {
        window.location.assign(PATHS.LOGIN);
      }
    }
    throw new ApiError("Download failed", response.status);
  }

  return response.blob();
};

export const apiDownload = async (path: string, fileName: string) => {
  const objectUrl = URL.createObjectURL(await fetchFile(path));
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(objectUrl);
};

/** Time a new browser tab gets to load a file before its address is released. */
const OPEN_FILE_MS = 60_000;

/** Shows a PDF in a new browser tab, at the given page. */
export const apiOpenPdf = async (path: string, page: number | null) => {
  // Opened before the request, or the browser blocks it as a pop-up.
  const view = window.open("", "_blank");
  if (!view) throw new ApiError("Allow pop-ups to open the document.", 0);
  try {
    const file = await fetchFile(path);
    // The type is fixed, so a file can never run as a web page in this app.
    const objectUrl = URL.createObjectURL(
      new Blob([file], { type: "application/pdf" }),
    );
    view.location.href = page ? `${objectUrl}#page=${page}` : objectUrl;
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), OPEN_FILE_MS);
  } catch (error) {
    view.close();
    throw error;
  }
};
