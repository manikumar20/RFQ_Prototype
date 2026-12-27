import { Router } from "express";
import { authRouter } from "./auth/authRoutes.js";
import { healthRouter } from "./health/healthRoutes.js";
import { mailRouter } from "./mail/mailRoutes.js";
import { manufacturerRouter } from "./manufacturers/manufacturerRoutes.js";
import { productRouter } from "./products/productRoutes.js";
import { rfqRouter } from "./rfq/rfqRoutes.js";
import { supplierRouter } from "./suppliers/supplierRoutes.js";
import { templateRouter } from "./templates/templateRoutes.js";
import { usersRouter } from "./users/usersRoutes.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/mail", mailRouter);
apiRouter.use("/rfqs", rfqRouter);
apiRouter.use("/manufacturers", manufacturerRouter);
apiRouter.use("/products", productRouter);
apiRouter.use("/suppliers", supplierRouter);
apiRouter.use("/templates", templateRouter);
apiRouter.use("/users", usersRouter);
