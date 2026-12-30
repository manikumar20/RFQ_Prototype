import type { Request, Response } from "express";
import { getAuthUser } from "../../middleware/auth.middleware.js";
import {
  askFieldException,
  askSupplierException,
  checkSourcing,
  getSourcing,
  setRfqEnquiryTerms,
  submitRfqEnquiries,
  submitRfqShortlist,
} from "../../services/rfq/rfqService.js";
import type { AuthUser } from "../../types/auth.js";

type Step<Input> = (rfqId: number, input: Input, user: AuthUser) => Promise<unknown>;

/** The body was checked by the route's schema. */
const handle =
  <Input>(step: Step<Input>, input: (body: any) => Input) =>
  async (request: Request, response: Response) => {
    response.json(
      await step(Number(request.params.id), input(request.body), getAuthUser(request)),
    );
  };

const none = () => undefined;

export const handleGetSourcing = handle(getSourcing, none);
export const handleCheckSourcing = handle(checkSourcing, none);
export const handleSubmitShortlist = handle(submitRfqShortlist, none);
export const handleSupplierException = handle(askSupplierException, (body) => body);
export const handleFieldException = handle(askFieldException, (body) => body);
export const handleEnquiryTerms = handle(setRfqEnquiryTerms, (body) => body);
export const handleSubmitEnquiries = handle(submitRfqEnquiries, (body) => body.enquiryIds);
