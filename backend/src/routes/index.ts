import { Router } from "express";
import { approvalRouter } from "./approvals/approvalRoutes.js";
import { authRouter } from "./auth/authRoutes.js";
import { healthRouter } from "./health/healthRoutes.js";
import { mailRouter } from "./mail/mailRoutes.js";
import { replyRouter } from "./mail/replyRoutes.js";
import { manufacturerRouter } from "./manufacturers/manufacturerRoutes.js";
import { productRouter } from "./products/productRoutes.js";
import { quoteRouter } from "./quotes/quoteRoutes.js";
import { rfqRouter } from "./rfq/rfqRoutes.js";
import { supplierRouter } from "./suppliers/supplierRoutes.js";
import { templateRouter } from "./templates/templateRoutes.js";
import { usersRouter } from "./users/usersRoutes.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/mail", mailRouter);
apiRouter.use("/approvals", approvalRouter);
apiRouter.use("/replies", replyRouter);
apiRouter.use("/", quoteRouter);
apiRouter.use("/rfqs", rfqRouter);
apiRouter.use("/manufacturers", manufacturerRouter);
apiRouter.use("/products", productRouter);
apiRouter.use("/suppliers", supplierRouter);
apiRouter.use("/templates", templateRouter);
apiRouter.use("/users", usersRouter);
