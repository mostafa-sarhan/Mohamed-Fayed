import type { RequestHandler } from "express";
import { identifyDevice } from "../../../lib/auth/device.js";
import { requestOrigin } from "../../../lib/audit.js";
import type {
  SetupCheckInput,
  SetupPasswordInput,
  SetupTotpConfirmInput,
  SetupTotpStartInput,
} from "../schemas/setup.schema.js";
import {
  checkSetupToken,
  confirmSetupTotp,
  setSetupPassword,
  startSetupTotp,
} from "../services/setup.service.js";

export const check: RequestHandler = async (req, res) => {
  const { token } = req.body as SetupCheckInput;
  res.json(await checkSetupToken(token));
};

export const setPassword: RequestHandler = async (req, res) => {
  const { token, password } = req.body as SetupPasswordInput;
  res.json(await setSetupPassword(token, password));
};

export const startTotp: RequestHandler = async (req, res) => {
  const { token } = req.body as SetupTotpStartInput;
  res.json(await startSetupTotp(token));
};

export const confirmTotp: RequestHandler = async (req, res) => {
  const { token, code } = req.body as SetupTotpConfirmInput;

  const result = await confirmSetupTotp(token, code, {
    device: identifyDevice(req),
    origin: requestOrigin(req),
  });

  // Deliberately no cookies: finishing setup does not sign anyone in. The
  // owner goes to the sign-in page and proves both factors, which is also the
  // first test that the app they just enrolled works.
  res.json(result);
};
