import type { RequestHandler } from "express";
import * as healthService from "../services/health.service.js";

export const getHealth: RequestHandler = async (_req, res) => {
  res.json(await healthService.getHealth());
};
