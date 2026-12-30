import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import multer, { MulterError } from "multer";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError, HTTP_STATUS } from "../utils/errors/index.js";

export const UPLOAD_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".png",
  ".jpg",
  ".jpeg",
  ".tif",
  ".tiff",
  ".webp",
];

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const uploadRoot =
  env.uploadDir ||
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../uploads/rfqs",
  );

const ensureUploadRoot = () => {
  fs.mkdirSync(uploadRoot, { recursive: true });
};

const extensionOf = (fileName: string) => {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) return "";
  return fileName.slice(dot).toLowerCase();
};

const storage = multer.diskStorage({
  destination: (_request, _file, callback) => {
    ensureUploadRoot();
    callback(null, uploadRoot);
  },
  filename: (_request, file, callback) => {
    const ext = extensionOf(file.originalname);
    const stamp = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    callback(null, `${stamp}${ext}`);
  },
});

const uploader = multer({
  storage,
  limits: { fileSize: MAX_FILE_BYTES },
  fileFilter: (_request, file, callback) => {
    const ext = extensionOf(file.originalname);
    if (!UPLOAD_EXTENSIONS.includes(ext)) {
      callback(
        AppError(
          HTTP_STATUS.BAD_REQUEST,
          "Upload a PDF, Word, Excel, or image file.",
          { code: "FILE_TYPE_NOT_ALLOWED" },
        ),
      );
      return;
    }
    callback(null, true);
  },
});

export const rfqDocumentUploadRoot = uploadRoot;

export const uploadRfqDocumentFile = (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  uploader.single("file")(request, response, (error) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof MulterError && error.code === "LIMIT_FILE_SIZE") {
      next(
        AppError(
          HTTP_STATUS.BAD_REQUEST,
          "File is too large. Maximum size is 25 MB.",
          { code: "FILE_TOO_LARGE" },
        ),
      );
      return;
    }
    next(error);
  });
};

const MAX_GROUP_FILES = 10;

export const uploadRfqDocumentGroupFiles = (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  uploader.array("files", MAX_GROUP_FILES)(request, response, (error) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(
          AppError(
            HTTP_STATUS.BAD_REQUEST,
            "A file is too large. Maximum size is 25 MB each.",
            { code: "FILE_TOO_LARGE" },
          ),
        );
        return;
      }
      if (error.code === "LIMIT_UNEXPECTED_FILE") {
        next(
          AppError(
            HTTP_STATUS.BAD_REQUEST,
            `Too many files. Maximum is ${MAX_GROUP_FILES} files per group.`,
            { code: "TOO_MANY_FILES" },
          ),
        );
        return;
      }
    }
    next(error);
  });
};
