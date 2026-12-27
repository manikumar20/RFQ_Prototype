import type { Request, Response } from "express";
import {
  createProduct,
  getProduct,
  listProducts,
  removeProduct,
  saveProduct,
} from "../../services/products/productService.js";
import type { ProductInput } from "../../types/masters.js";
import { HTTP_STATUS } from "../../utils/errors/index.js";

export const handleListProducts = async (
  request: Request,
  response: Response,
) => {
  response.json(await listProducts(request.query));
};

export const handleGetProduct = async (
  request: Request,
  response: Response,
) => {
  response.json(await getProduct(Number(request.params.id)));
};

export const handleCreateProduct = async (
  request: Request,
  response: Response,
) => {
  const created = await createProduct(request.body as ProductInput);
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateProduct = async (
  request: Request,
  response: Response,
) => {
  const updated = await saveProduct(
    Number(request.params.id),
    request.body as ProductInput,
  );
  response.json(updated);
};

export const handleDeleteProduct = async (
  request: Request,
  response: Response,
) => {
  await removeProduct(Number(request.params.id));
  response.status(HTTP_STATUS.NO_CONTENT).send();
};
