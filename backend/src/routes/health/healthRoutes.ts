import { Router } from "express";
import { handleGetHealthStatus } from "../../controllers/health/healthController.js";

export const healthRouter = Router();

healthRouter.get("/", handleGetHealthStatus);
