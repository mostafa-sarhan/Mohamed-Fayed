import type { RequestHandler } from "express";
import * as healthService from "./health.service.js";

export const getHealth: RequestHandler = async (_req, res) => {
  res.json(await healthService.getHealth());
};
