import type { ErrorRequestHandler } from "express";
import { isAppError, HTTP_STATUS } from "../utils/errors/index.js";

export const errorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  _next,
) => {
  if (isAppError(error)) {
    response.status(error.statusCode).json({
      error: {
        message: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      },
    });
    return;
  }

  console.error(error);

  response.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
    error: {
      message: "Internal server error",
      code: "INTERNAL_SERVER_ERROR",
    },
  });
};
