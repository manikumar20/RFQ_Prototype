export type ApiErrorBody = {
  error?: {
    message?: string;
    code?: string;
    details?: {
      issues?: Array<{ message?: string }>;
      [key: string]: unknown;
    };
  };
  message?: string;
};
