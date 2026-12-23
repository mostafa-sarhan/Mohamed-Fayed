import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Request, RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { getAdmin } from "../../../types/request-admin.js";
import type {
  GrantAccessInput,
  RevokeAccessInput,
  StudentDeviceParams,
  StudentExportQuery,
  StudentIdParams,
  StudentListQuery,
  SuspendInput,
} from "../schemas/students.schema.js";
import {
  exportFilename,
  exportStudents,
  getStudent,
  grantAccess,
  listStudents,
  recordExport,
  resetStudentDevices,
  revokeAccess,
  signOutStudentDevice,
  suspendStudent,
  unsuspendStudent,
  type StudentActionContext,
} from "../services/students/index.js";

/** Who is acting, from the guard and the request — never from the body. */
function contextOf(req: Request): StudentActionContext {
  return { actorId: getAdmin(req).userId, origin: requestOrigin(req) };
}

export const list: RequestHandler = async (req, res) => {
  res.json(await listStudents(req.query as unknown as StudentListQuery));
};

/**
 * The CSV, written to the response as it is produced.
 *
 * Streamed rather than assembled: the service hands back one batch at a time
 * and each is written and forgotten, so the memory cost does not grow with
 * the number of students.
 *
 * `pipeline` rather than a loop with a hand-rolled wait for "drain". It does
 * the same backpressure — a fast database and a slow connection must not
 * fill memory with the rows streaming was meant to avoid holding — and it
 * does the two things the loop cannot:
 *
 * - **A browser that goes away stops the work.** Writing to a socket nobody
 *   is reading returns false, and the loop would then wait for a "drain"
 *   that can never come: the request, its generator and its open database
 *   queries would all stay alive until the process restarted. `pipeline`
 *   destroys the source instead, which returns the generator and unwinds it.
 * - **A failure part-way through breaks the download.** The error reaches
 *   the error handler, which sees the answer has already begun and lets
 *   Express close the connection — so a half-written file announces itself
 *   rather than opening as a short but perfectly valid CSV.
 *
 * The audit row is written first, on purpose. A download that is cancelled
 * halfway still took the data as far as the owner's machine, and a log that
 * only records completed exports is a log that misses the interesting ones.
 */
export const exportCsv: RequestHandler = async (req, res) => {
  const query = req.query as unknown as StudentExportQuery;
  await recordExport(query, contextOf(req));

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${exportFilename(query)}"`);
  // The filename is built from a fixed set of filter names and a date, so
  // there is nothing in it a header could be broken with.

  await pipeline(Readable.from(exportStudents(query), { objectMode: false }), res);
};

export const detail: RequestHandler = async (req, res) => {
  const { id } = req.params as unknown as StudentIdParams;
  res.json(await getStudent(id));
};

/**
 * Every action answers with the student as they now are.
 *
 * The page redraws from this rather than guessing what changed, which is why
 * there are no optimistic updates on the other side: one answer, one truth,
 * and no window where the screen and the database disagree.
 */
async function answerWithStudent(req: Request, res: Parameters<RequestHandler>[1]): Promise<void> {
  const { id } = req.params as unknown as StudentIdParams;
  res.json(await getStudent(id));
}

export const grant: RequestHandler = async (req, res) => {
  const { id } = req.params as unknown as StudentIdParams;
  await grantAccess(id, req.body as GrantAccessInput, contextOf(req));
  await answerWithStudent(req, res);
};

export const revoke: RequestHandler = async (req, res) => {
  const { id } = req.params as unknown as StudentIdParams;
  const { reason } = req.body as RevokeAccessInput;
  await revokeAccess(id, reason, contextOf(req));
  await answerWithStudent(req, res);
};

export const suspend: RequestHandler = async (req, res) => {
  const { id } = req.params as unknown as StudentIdParams;
  const { reason } = req.body as SuspendInput;
  await suspendStudent(id, reason, contextOf(req));
  await answerWithStudent(req, res);
};

export const unsuspend: RequestHandler = async (req, res) => {
  const { id } = req.params as unknown as StudentIdParams;
  await unsuspendStudent(id, contextOf(req));
  await answerWithStudent(req, res);
};

export const resetDevices: RequestHandler = async (req, res) => {
  const { id } = req.params as unknown as StudentIdParams;
  await resetStudentDevices(id, contextOf(req));
  await answerWithStudent(req, res);
};

export const signOutDevice: RequestHandler = async (req, res) => {
  const { id, sessionId } = req.params as unknown as StudentDeviceParams;
  await signOutStudentDevice(id, sessionId, contextOf(req));
  await answerWithStudent(req, res);
};
