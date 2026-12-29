import { adminRequest } from "./admin.api";

/**
 * The student routes, as the dashboard sees them.
 *
 * Every action answers with the whole student as they now are, and the page
 * redraws from that. The alternative — guessing what changed and patching the
 * screen — is how an interface ends up showing something the database does
 * not agree with, and these are the screens where that matters most.
 */

export const STUDENT_FILTERS = ["all", "enrolled", "unpaid", "suspended", "flagged"] as const;
export type StudentFilter = (typeof STUDENT_FILTERS)[number];

export type StudentAccess = "enrolled" | "unpaid" | "suspended";

export type StudentRow = {
  id: string;
  name: string;
  email: string;
  access: StudentAccess;
  flagged: boolean;
  activeDevices: number;
  deviceLimit: number;
  joinedAt: string;
  lastActiveAt: string | null;
};

export type StudentListResult = {
  students: StudentRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<StudentFilter, number>;
};

export type StudentDevice = {
  id: string;
  label: string;
  lastSeenAt: string;
  createdAt: string;
};

export type ActivityOutcome = "SIGNED_IN" | "REFUSED" | "RESOLVED" | "COOLDOWN";

export type StudentDetail = {
  id: string;
  name: string;
  email: string;
  emailConfirmed: boolean;
  access: StudentAccess;
  flagged: boolean;
  joinedAt: string;
  lastActiveAt: string | null;
  suspendedAt: string | null;
  suspendReason: string | null;
  /** Live or revoked: what they paid stays true after access is taken away. */
  enrolment: {
    courseTitle: string;
    source: "CARD" | "INSTAPAY" | "MANUAL";
    grantedAt: string;
    note: string | null;
    revokedAt: string | null;
    revokeReason: string | null;
  } | null;
  payment: {
    amountCents: number;
    currency: string;
    provider: "XPAY" | "INSTAPAY" | "MANUAL";
    paidAt: string | null;
    reference: string | null;
  } | null;
  devices: StudentDevice[];
  deviceLimit: number;
  cooldownUntil: string | null;
  /**
   * How many of the window's device removals are spent, and of how many.
   *
   * Optional for the same reason as `keyRush`: an API a version behind does
   * not send them, and the page has to survive that rather than break.
   */
  removalsUsed?: number;
  removalsAllowed?: number;
  /**
   * This account asked for most of the course's film keys within a few
   * minutes, which is not what watching looks like.
   *
   * Null almost always. A note for the owner and nothing more: the student
   * is never blocked, never signed out and never told, because the honest
   * causes are real — a flaky connection retrying, a reopened tab, somebody
   * skimming for their place.
   */
  keyRush?: {
    /** Distinct lessons whose keys were asked for inside the window. */
    lessons: number;
    /** Published lessons in the course at the time. */
    ofTotal: number;
    from: string;
    to: string;
  } | null;
  activity: { id: string; label: string; at: string; outcome: ActivityOutcome }[];
  stats: { distinctDevices: number; refusedAttempts: number; days: number };
  /** The asking price, to start the grant dialog from. Null before a course. */
  course: { title: string; priceCents: number; currency: string } | null;
};

/** The query string the list and the export share. */
export type StudentQuery = { filter: StudentFilter; q: string; page: number };

/**
 * Only what differs from the default goes in the address.
 *
 * `/admin/students` rather than `/admin/students?filter=all&q=&page=1`: the
 * URL a person copies should say what they are looking at and nothing else.
 */
export function studentSearchParams(query: StudentQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.filter !== "all") params.set("filter", query.filter);
  if (query.q !== "") params.set("q", query.q);
  if (query.page !== 1) params.set("page", String(query.page));
  return params;
}

export function getStudents(
  query: StudentQuery,
  options: { signal?: AbortSignal } = {},
): Promise<StudentListResult> {
  const params = studentSearchParams(query);
  const suffix = params.size === 0 ? "" : `?${params.toString()}`;
  return adminRequest(`/students${suffix}`, options);
}

export function getStudent(
  id: string,
  options: { signal?: AbortSignal } = {},
): Promise<StudentDetail> {
  return adminRequest(`/students/${encodeURIComponent(id)}`, options);
}

/** Where the browser should go to download the current view. */
export function studentExportUrl(query: Pick<StudentQuery, "filter" | "q">): string {
  const params = studentSearchParams({ ...query, page: 1 });
  const suffix = params.size === 0 ? "" : `?${params.toString()}`;
  return `/api/admin/students/export${suffix}`;
}

/* -- the actions ----------------------------------------------------------- */

export type GrantAccessInput =
  | { method: "INSTAPAY"; amountCents: number; reference: string; note?: string }
  | { method: "FREE"; note?: string };

const at = (id: string, path: string) => `/students/${encodeURIComponent(id)}${path}`;

export function postGrantAccess(id: string, body: GrantAccessInput): Promise<StudentDetail> {
  return adminRequest(at(id, "/access"), { method: "POST", body });
}

export function postRevokeAccess(id: string, reason: string): Promise<StudentDetail> {
  return adminRequest(at(id, "/access/revoke"), { method: "POST", body: { reason } });
}

export function postSuspend(id: string, reason: string): Promise<StudentDetail> {
  return adminRequest(at(id, "/suspend"), { method: "POST", body: { reason } });
}

export function postUnsuspend(id: string): Promise<StudentDetail> {
  return adminRequest(at(id, "/unsuspend"), { method: "POST" });
}

export function postResetDevices(id: string): Promise<StudentDetail> {
  return adminRequest(at(id, "/devices/reset"), { method: "POST" });
}

export function deleteStudentDevice(id: string, sessionId: string): Promise<StudentDetail> {
  return adminRequest(at(id, `/devices/${encodeURIComponent(sessionId)}`), { method: "DELETE" });
}
