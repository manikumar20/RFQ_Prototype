import type { Request, Response } from "express";
import {
  createManufacturer,
  getManufacturer,
  listManufacturers,
  removeManufacturer,
  saveManufacturer,
} from "../../services/manufacturers/manufacturerService.js";
import type { ManufacturerInput } from "../../types/masters.js";
import { HTTP_STATUS } from "../../utils/errors/index.js";

export const handleListManufacturers = async (
  request: Request,
  response: Response,
) => {
  response.json(await listManufacturers(request.query));
};

export const handleGetManufacturer = async (
  request: Request,
  response: Response,
) => {
  response.json(await getManufacturer(Number(request.params.id)));
};

export const handleCreateManufacturer = async (
  request: Request,
  response: Response,
) => {
  const created = await createManufacturer(request.body as ManufacturerInput);
  response.status(HTTP_STATUS.CREATED).json(created);
};

export const handleUpdateManufacturer = async (
  request: Request,
  response: Response,
) => {
  const updated = await saveManufacturer(
    Number(request.params.id),
    request.body as ManufacturerInput,
  );
  response.json(updated);
};

export const handleDeleteManufacturer = async (
  request: Request,
  response: Response,
) => {
  await removeManufacturer(Number(request.params.id));
  response.status(HTTP_STATUS.NO_CONTENT).send();
};
