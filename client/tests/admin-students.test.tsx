import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import type { StudentDetail } from "../src/features/admin/students.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";
import { isOverview, QUIET_OVERVIEW } from "./helpers/overview";

/**
 * The students list and one student's page.
 *
 * The list is driven entirely by the address bar, so most of these tests are
 * really about the URL: what it holds, what it does not, and what happens
 * when two answers come back out of order.
 */

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const OWNER = {
  name: "Mohamed Fayed",
  email: "owner@example.com",
  passwordChangedAt: "2026-12-20T10:00:00.000Z",
  totpEnabledAt: "2026-12-20T10:05:00.000Z",
  recoveryCodesLeft: 10,
};

const ROW = {
  id: "stu_1",
  name: "Sara Ali",
  email: "sara.ali@example.com",
  access: "enrolled" as const,
  flagged: false,
  activeDevices: 2,
  deviceLimit: 2,
  joinedAt: "2026-12-03T09:00:00.000Z",
  lastActiveAt: "2026-12-23T08:00:00.000Z",
};

const COUNTS = { all: 1, enrolled: 1, unpaid: 0, suspended: 0, flagged: 0 };

const listBody = (students: (typeof ROW)[] = [ROW], extra: Record<string, unknown> = {}) => ({
  students,
  total: students.length,
  page: 1,
  pageSize: 25,
  counts: COUNTS,
  ...extra,
});

const DETAIL = {
  id: "stu_1",
  name: "Sara Ali",
  email: "sara.ali@example.com",
  emailConfirmed: true,
  access: "unpaid" as const,
  flagged: false,
  joinedAt: "2026-12-03T09:00:00.000Z",
  lastActiveAt: "2026-12-23T08:00:00.000Z",
  suspendedAt: null,
  suspendReason: null,
  enrolment: null,
  payment: null,
  devices: [
    {
      id: "sess_1",
      label: "Chrome on Windows",
      lastSeenAt: "2026-12-23T08:00:00.000Z",
      createdAt: "2026-12-03T09:00:00.000Z",
    },
  ],
  deviceLimit: 2,
  cooldownUntil: null,
  removalsUsed: 0,
  removalsAllowed: 3,
  keyRush: null,
  activity: [],
  stats: { distinctDevices: 1, refusedAttempts: 0, days: 30 },
  course: null,
};

const enrolled = { ...DETAIL, access: "enrolled" as const, enrolment: { courseTitle: "AI Commercials", source: "INSTAPAY" as const, grantedAt: "2026-12-23T09:00:00.000Z", note: null, revokedAt: null, revokeReason: null }, payment: { amountCents: 250_050, currency: "EGP", provider: "INSTAPAY" as const, paidAt: "2026-12-23T09:00:00.000Z", reference: "AB 12 CD" } };

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function serve(handler: Handler) {
  const calls: { url: string; method: string; body: unknown }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = urlOf(input);
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method: init?.method ?? "GET", body });
      return await handler(url, init);
    }),
  );

  return calls;
}

/** The ordinary case: a signed-in owner and whatever the test serves. */
const base =
  (handler: Handler): Handler =>
  (url, init) => {
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
    if (isOverview(url)) return json(200, QUIET_OVERVIEW);
    if (url.includes("/admin/students")) return handler(url, init);
    return json(200, OWNER);
  };

let path = "";
let search = "";

function Here() {
  const location = useLocation();
  path = location.pathname;
  search = location.search;
  return null;
}

function renderAdmin(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <Here />
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

const dialog = () => screen.getByRole("dialog");

beforeEach(() => {
  resetAdminRefreshState();
  resetRefreshState();
  sessionStorage.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

/* -- the list -------------------------------------------------------------- */

describe("the students list", () => {
  it("shows the rows, the counts and the total", async () => {
    serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students");

    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(await screen.findAllByText("Sara Ali")).not.toHaveLength(0);
    expect(screen.getByText("1 account · 1 enrolled")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /All/ })).toHaveAttribute("aria-selected", "true");
  });

  it("asks for nothing extra when the view is the default one", async () => {
    const calls = serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students");

    await screen.findAllByText("Sara Ali");

    const asked = calls.find((call) => call.url.includes("/admin/students"))!;
    // `/students`, not `/students?filter=all&q=&page=1`.
    expect(asked.url).toMatch(/\/admin\/students$/);
  });

  it("puts the filter in the address, and reads it back", async () => {
    const user = userEvent.setup();
    const calls = serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students");

    await screen.findAllByText("Sara Ali");
    await user.click(screen.getByRole("tab", { name: /Suspended/ }));

    await waitFor(() => expect(search).toBe("?filter=suspended"));
    await waitFor(() =>
      expect(calls.some((call) => call.url.includes("filter=suspended"))).toBe(true),
    );
  });

  it("opens straight into the view its address names", async () => {
    const calls = serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students?filter=flagged&q=sara&page=3");

    await screen.findAllByText("Sara Ali");

    const asked = calls.find((call) => call.url.includes("/admin/students"))!;
    expect(asked.url).toContain("filter=flagged");
    expect(asked.url).toContain("q=sara");
    expect(asked.url).toContain("page=3");
    // And the box shows what is being searched for.
    expect(screen.getByLabelText("Search name or email")).toHaveValue("sara");
  });

  /**
   * Real timers, not fake ones: Testing Library's own waiting runs on
   * timers too, so freezing them deadlocks the first `findBy`. The hook
   * waits 300 ms, so the test waits a little longer and no longer.
   */
  it("waits for a pause before asking, rather than once per keystroke", async () => {
    const user = userEvent.setup();
    const calls = serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students");

    await screen.findAllByText("Sara Ali");
    const before = calls.length;

    await user.type(screen.getByLabelText("Search name or email"), "sara");
    // Four keystrokes, and not one request for any of them yet.
    expect(calls.length).toBe(before);

    await waitFor(() => expect(calls.length).toBe(before + 1), { timeout: 1500 });
    expect(calls[calls.length - 1]!.url).toContain("q=sara");

    // One request for the whole word, not four.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(calls.length).toBe(before + 1);
  });

  /**
   * The race. A slow answer for "sa" must never replace a fast one for
   * "sara", however long it takes to arrive.
   */
  it("never lets an older answer replace a newer one", async () => {
    const releases: ((value: Response) => void)[] = [];

    serve(
      base((url) => {
        if (url.includes("q=")) {
          return new Promise<Response>((resolve) => {
            releases.push(resolve);
          });
        }
        return json(200, listBody());
      }),
    );

    const user = userEvent.setup();
    renderAdmin("/admin/students");
    await screen.findAllByText("Sara Ali");

    const box = screen.getByLabelText("Search name or email");
    await user.type(box, "sa");
    await waitFor(() => expect(releases.length).toBe(1));

    await user.clear(box);
    await user.type(box, "sara");
    await waitFor(() => expect(releases.length).toBe(2));

    // The newer one lands first, then the older one.
    releases[1]!(json(200, listBody([{ ...ROW, name: "Newer answer" }])));
    await screen.findAllByText("Newer answer");

    releases[0]!(json(200, listBody([{ ...ROW, name: "Older answer" }])));

    // Give the stale answer every chance to overwrite the screen.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Older answer")).toBeNull();
    expect(screen.getAllByText("Newer answer")).not.toHaveLength(0);
  });

  it("goes back to page one when the search changes", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students?page=4");

    await screen.findAllByText("Sara Ali");
    await user.type(screen.getByLabelText("Search name or email"), "x");

    // Page four of everybody is not a place a search for "x" has any claim on.
    await waitFor(() => expect(search).toBe("?q=x"), { timeout: 1500 });
  });

  it("says so plainly when nothing matches", async () => {
    serve(base(() => json(200, { ...listBody([]), counts: { ...COUNTS, all: 0 } })));
    renderAdmin("/admin/students?q=nobody");

    expect(await screen.findByText(/Nothing matches that/i)).toBeInTheDocument();
  });

  it("says something different when there are no students at all", async () => {
    serve(base(() => json(200, { ...listBody([]), counts: { ...COUNTS, all: 0, enrolled: 0 } })));
    renderAdmin("/admin/students");

    expect(await screen.findByText(/No students yet/i)).toBeInTheDocument();
  });

  it("offers Try again when the list will not load", async () => {
    const user = userEvent.setup();
    let down = true;

    serve(base(() => (down ? json(503, { error: { code: "UNAVAILABLE" } }) : json(200, listBody()))));
    renderAdmin("/admin/students");

    await screen.findByRole("alert");
    down = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findAllByText("Sara Ali")).not.toHaveLength(0);
  });

  it("carries the view into the link to a student", async () => {
    serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students?filter=flagged&page=2");

    const links = await screen.findAllByRole("link", { name: "Sara Ali" });
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("filter=flagged"));
    expect(links[0]).toHaveAttribute("href", expect.stringContaining("page=2"));
  });

  it("points Export CSV at the view in force", async () => {
    serve(base(() => json(200, listBody())));
    renderAdmin("/admin/students?filter=unpaid&q=ali");

    const link = await screen.findByRole("link", { name: "Export CSV" });
    expect(link).toHaveAttribute("href", "/api/admin/students/export?filter=unpaid&q=ali");
  });
});

describe("finding a student from the sidebar", () => {
  it("opens the list with the search focused", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, listBody())));
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await user.click(screen.getAllByRole("button", { name: /Find a student/ })[0]!);

    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(path).toBe("/admin/students");
    await waitFor(() => expect(screen.getByLabelText("Search name or email")).toHaveFocus());
  });

  it("does the same with Cmd+K from anywhere", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, listBody())));
    renderAdmin("/admin/settings");

    await screen.findByRole("heading", { level: 1, name: "Settings" });
    await user.keyboard("{Meta>}k{/Meta}");

    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(path).toBe("/admin/students");
  });
});

/* -- one student ----------------------------------------------------------- */

/** Serves the detail, and whatever the actions should answer. */
const student = (
  detail: StudentDetail = DETAIL,
  actions: Record<string, () => Response> = {},
): Handler =>
  base((url, init) => {
    for (const [suffix, reply] of Object.entries(actions)) {
      if (url.endsWith(suffix)) return reply();
    }
    if (init?.method === "DELETE" || init?.method === "POST") return json(200, detail);
    return json(200, detail);
  });

const onStudent = () => screen.findByRole("heading", { level: 1, name: "Sara Ali" });

/**
 * The Sign out inside a device row.
 *
 * The sidebar has one of its own, for the owner's session, which is why this
 * is scoped to the row rather than found by name alone.
 */
const deviceSignOut = () => {
  const row = screen.getByText("Chrome on Windows").closest("div.flex.items-center")!;
  return within(row as HTMLElement).getByRole("button", { name: "Sign out" });
};

describe("a student's page", () => {
  it("shows who they are and what they have", async () => {
    serve(student(enrolled));
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    expect(screen.getByText("AI Commercials")).toBeInTheDocument();
    // Exactly what was paid, piastres and all.
    expect(screen.getByText("EGP 2,500.50")).toBeInTheDocument();
    expect(screen.getByText("Chrome on Windows")).toBeInTheDocument();
  });

  it("shows a clear page for a student who is not there, and stays signed in", async () => {
    serve(base(() => json(404, { error: { code: "STUDENT_NOT_FOUND", message: "No such student." } })));
    renderAdmin("/admin/students/gone");

    await screen.findByRole("heading", { level: 1, name: "Student not found" });
    // Still inside the dashboard, not thrown out to the sign-in page.
    expect(path).toBe("/admin/students/gone");
    expect(screen.getByRole("link", { name: "All students" })).toBeInTheDocument();
  });

  it("keeps the view it was opened from in the link back", async () => {
    serve(student());
    renderAdmin("/admin/students/stu_1?filter=unpaid&page=2");

    await onStudent();
    expect(screen.getByRole("link", { name: "All students" })).toHaveAttribute(
      "href",
      "/admin/students?filter=unpaid&page=2",
    );
  });

  /** Removing access is not a refund, and the page must not imply it was. */
  it("still shows the money after access was taken away", async () => {
    serve(
      student({
        ...enrolled,
        access: "unpaid",
        enrolment: {
          ...enrolled.enrolment,
          revokedAt: "2026-12-22T10:00:00.000Z",
          revokeReason: "Refunded by transfer.",
        },
      }),
    );
    renderAdmin("/admin/students/stu_1");

    await onStudent();

    expect(screen.getByText("EGP 2,500.50")).toBeInTheDocument();
    expect(screen.getByText(/Access removed .*Refunded by transfer\./)).toBeInTheDocument();
    // And they cannot watch it: both things are true at once. The tag beside
    // their name and the Status row agree.
    expect(screen.getAllByText("Unpaid").length).toBeGreaterThan(0);
  });

  it("says when the email is not confirmed", async () => {
    serve(student({ ...DETAIL, emailConfirmed: false }));
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    expect(screen.getByText("Email not confirmed")).toBeInTheDocument();
  });

  it("gives the activity table clock times, not 'days ago'", async () => {
    const at = new Date();
    at.setHours(18, 42, 0, 0);

    serve(
      student({
        ...DETAIL,
        activity: [{ id: "a1", label: "Chrome on Android", at: at.toISOString(), outcome: "REFUSED" }],
      }),
    );
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    // Four attempts in one evening read very differently from four in a month.
    expect(screen.getByText("Today, 18:42")).toBeInTheDocument();
    expect(screen.getByText("Refused")).toBeInTheDocument();
  });

  it("warns softly about shared-looking devices", async () => {
    serve(
      student({
        ...DETAIL,
        flagged: true,
        stats: { distinctDevices: 5, refusedAttempts: 7, days: 30 },
      }),
    );
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    expect(
      screen.getByText(/5 different devices and 7 refused sign-ins in 30 days/i),
    ).toBeInTheDocument();
    // "may be", not "is": clearing cookies looks the same.
    expect(screen.getByText(/This account may be shared/i)).toBeInTheDocument();
  });
});

describe("granting access", () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Grant access" }));
    return screen.findByRole("dialog");
  };

  it("sends whole piastres, never a fraction", async () => {
    const user = userEvent.setup();
    const calls = serve(student(DETAIL, { "/access": () => json(200, enrolled) }));
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    await open(user);

    await user.type(within(dialog()).getByLabelText("Amount in EGP"), "2,500.50");
    await user.type(within(dialog()).getByLabelText("InstaPay reference"), "AB 12 CD");
    await user.click(within(dialog()).getByRole("button", { name: "Give access" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/Sara Ali now has access/),
    );

    const sent = calls.find((call) => call.url.endsWith("/access"))!;
    expect(sent.body).toEqual({
      method: "INSTAPAY",
      amountCents: 250_050,
      reference: "AB 12 CD",
    });
  });

  it("starts from the course price, and lets it be typed over", async () => {
    const user = userEvent.setup();
    const priced = {
      ...DETAIL,
      course: { title: "AI Commercials", priceCents: 250_000, currency: "EGP" },
    };
    const calls = serve(student(priced, { "/access": () => json(200, enrolled) }));
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    await open(user);

    const amount = within(dialog()).getByLabelText("Amount in EGP");
    expect(amount).toHaveValue("2,500");

    // A discount agreed by phone: the field is ordinary, not a decision.
    await user.clear(amount);
    await user.type(amount, "2000");
    await user.type(within(dialog()).getByLabelText("InstaPay reference"), "AB12CD");
    await user.click(within(dialog()).getByRole("button", { name: "Give access" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/now has access/),
    );
    expect(calls.find((call) => call.url.endsWith("/access"))!.body).toMatchObject({
      amountCents: 200_000,
    });
  });

  it("starts empty when the course has no price yet", async () => {
    const user = userEvent.setup();
    serve(student({ ...DETAIL, course: { title: "AI Commercials", priceCents: 0, currency: "EGP" } }));
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    await open(user);

    // Zero means "not set", not "free".
    expect(within(dialog()).getByLabelText("Amount in EGP")).toHaveValue("");
  });

  it("will not send an amount it cannot read", async () => {
    const user = userEvent.setup();
    const calls = serve(student());
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    await open(user);

    await user.type(within(dialog()).getByLabelText("Amount in EGP"), "lots");
    await user.type(within(dialog()).getByLabelText("InstaPay reference"), "AB12CD");
    await user.click(within(dialog()).getByRole("button", { name: "Give access" }));

    expect(await screen.findByText(/Enter an amount, like 2500/i)).toBeInTheDocument();
    expect(calls.some((call) => call.url.endsWith("/access"))).toBe(false);
  });

  it("asks for no amount at all on a free grant", async () => {
    const user = userEvent.setup();
    const calls = serve(student(DETAIL, { "/access": () => json(200, enrolled) }));
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    await open(user);

    await user.click(within(dialog()).getByRole("radio", { name: /Free access/ }));
    expect(within(dialog()).queryByLabelText("Amount in EGP")).toBeNull();

    await user.click(within(dialog()).getByRole("button", { name: "Give access" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/now has access/),
    );
    expect(calls.find((call) => call.url.endsWith("/access"))!.body).toEqual({ method: "FREE" });
  });

  it("says plainly when the reference was already used", async () => {
    const user = userEvent.setup();
    serve(
      student(DETAIL, {
        "/access": () =>
          json(409, {
            error: { code: "REFERENCE_USED", message: "That InstaPay reference has already been recorded." },
          }),
      }),
    );
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    await open(user);

    await user.type(within(dialog()).getByLabelText("Amount in EGP"), "2500");
    await user.type(within(dialog()).getByLabelText("InstaPay reference"), "AB12CD");
    await user.click(within(dialog()).getByRole("button", { name: "Give access" }));

    expect(await screen.findByText(/already been recorded/i)).toBeInTheDocument();
    // The dialog stays open, with what was typed still in it.
    expect(within(dialog()).getByLabelText("InstaPay reference")).toHaveValue("AB12CD");
  });

  /**
   * The other tab got there first. Saying "something went wrong" would be
   * blaming the owner for a race they did not run.
   */
  it("says what happened when another tab already gave access", async () => {
    const user = userEvent.setup();
    serve(
      student(DETAIL, {
        "/access": () =>
          json(409, { error: { code: "ALREADY_ENROLLED", message: "Already enrolled." } }),
      }),
    );
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    await open(user);
    await user.click(within(dialog()).getByRole("radio", { name: /Free access/ }));
    await user.click(within(dialog()).getByRole("button", { name: "Give access" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sara Ali already has access."),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends one request however many times the button is pressed", async () => {
    const user = userEvent.setup();
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    const calls = serve(
      base(async (url, init) => {
        if (url.endsWith("/access") && init?.method === "POST") {
          await held;
          return json(200, enrolled);
        }
        return json(200, DETAIL);
      }),
    );

    renderAdmin("/admin/students/stu_1");
    await onStudent();
    await open(user);
    await user.click(within(dialog()).getByRole("radio", { name: /Free access/ }));

    const button = within(dialog()).getByRole("button", { name: "Give access" });
    await user.click(button);
    await user.click(button);
    await user.click(button);

    release?.();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/now has access/));

    expect(calls.filter((call) => call.url.endsWith("/access"))).toHaveLength(1);
  });
});

describe("suspending", () => {
  it("needs a reason, then says what happened", async () => {
    const user = userEvent.setup();
    const suspended = { ...DETAIL, access: "suspended" as const, suspendReason: "Shared." };
    const calls = serve(student(DETAIL, { "/suspend": () => json(200, suspended) }));

    renderAdmin("/admin/students/stu_1");
    await onStudent();

    await user.click(screen.getByRole("button", { name: "Suspend" }));
    const box = await screen.findByRole("dialog");

    // Nothing to send until there is a reason.
    expect(within(box).getByRole("button", { name: "Suspend account" })).toBeDisabled();

    await user.type(within(box).getByLabelText(/Reason/), "Shared.");
    await user.click(within(box).getByRole("button", { name: "Suspend account" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Sara Ali was suspended and signed out of every device.",
      ),
    );
    expect(calls.find((call) => call.url.endsWith("/suspend"))!.body).toEqual({ reason: "Shared." });

    // And there is no Undo — lifting it is its own decision.
    expect(screen.queryByRole("button", { name: /Undo/i })).toBeNull();
  });

  it("offers to lift it once they are suspended", async () => {
    const user = userEvent.setup();
    const suspended = { ...DETAIL, access: "suspended" as const, suspendReason: "Shared." };
    serve(student(suspended, { "/unsuspend": () => json(200, DETAIL) }));

    renderAdmin("/admin/students/stu_1");
    await onStudent();

    expect(screen.queryByRole("button", { name: "Suspend" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Lift suspension" }));

    const box = await screen.findByRole("dialog");
    // Lifting asks for nothing: the reason that matters was recorded already.
    expect(within(box).queryByLabelText(/Reason/)).toBeNull();

    await user.click(within(box).getByRole("button", { name: "Lift suspension" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sara Ali can sign in again."),
    );
  });
});

describe("removing access", () => {
  it("says the payment stays, and needs a reason", async () => {
    const user = userEvent.setup();
    const calls = serve(student(enrolled, { "/access/revoke": () => json(200, DETAIL) }));

    renderAdmin("/admin/students/stu_1");
    await onStudent();

    await user.click(screen.getByRole("button", { name: "Remove access" }));
    const box = await screen.findByRole("dialog");

    expect(within(box).getByText(/not a refund/i)).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Remove access" })).toBeDisabled();

    await user.type(within(box).getByLabelText(/Reason/), "Refunded.");
    await user.click(within(box).getByRole("button", { name: "Remove access" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sara Ali no longer has access."),
    );
    expect(calls.find((call) => call.url.endsWith("/access/revoke"))!.body).toEqual({
      reason: "Refunded.",
    });
  });
});

describe("devices", () => {
  it("signs one out at once, with no dialog", async () => {
    const user = userEvent.setup();
    const calls = serve(student(DETAIL, { "/devices/sess_1": () => json(200, { ...DETAIL, devices: [] }) }));

    renderAdmin("/admin/students/stu_1");
    await onStudent();

    await user.click(deviceSignOut());

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Chrome on Windows was signed out."),
    );
    expect(calls.find((call) => call.url.endsWith("/devices/sess_1"))!.method).toBe("DELETE");
    await waitFor(() => expect(screen.getByText(/Not signed in on any device/i)).toBeInTheDocument());
  });

  it("treats a device that is already gone as the outcome being asked for", async () => {
    const user = userEvent.setup();
    serve(
      student(DETAIL, {
        "/devices/sess_1": () =>
          json(404, { error: { code: "DEVICE_NOT_FOUND", message: "Not signed in." } }),
      }),
    );

    renderAdmin("/admin/students/stu_1");
    await onStudent();
    await user.click(deviceSignOut());

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/already signed out/),
    );
    // Not an error, and still on the page.
    expect(path).toBe("/admin/students/stu_1");
  });

  it("asks before resetting, and says what resetting does", async () => {
    const user = userEvent.setup();
    const calls = serve(student(DETAIL, { "/devices/reset": () => json(200, { ...DETAIL, devices: [] }) }));

    renderAdmin("/admin/students/stu_1");
    await onStudent();

    await user.click(screen.getByRole("button", { name: "Reset devices" }));
    const box = await screen.findByRole("dialog");

    expect(within(box).getByText(/without waiting seven days/i)).toBeInTheDocument();

    await user.click(within(box).getByRole("button", { name: "Reset devices" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Sara Ali's devices were reset."),
    );
    expect(calls.some((call) => call.url.endsWith("/devices/reset"))).toBe(true);
  });
});

/**
 * The note about an account collecting the course's film keys.
 *
 * A note, and that is the whole feature. These tests are mostly about what
 * the page must *not* do with it: no button, no action, nothing that blocks,
 * and nothing at all on a student who was simply watching.
 */
describe("the film-keys note", () => {
  const RUSHED: StudentDetail = {
    ...enrolled,
    keyRush: {
      lessons: 38,
      ofTotal: 42,
      from: "2026-12-23T09:00:00.000Z",
      to: "2026-12-23T09:04:00.000Z",
    },
  };

  /**
   * An API a version behind sends no `keyRush` at all.
   *
   * `undefined` read as "there is a note" put a crash on the owner's student
   * page during a deployment where the client went up first.
   */
  it("says nothing when the server did not send the field", async () => {
    const older = { ...enrolled } as StudentDetail;
    delete older.keyRush;
    serve(student(older));
    renderAdmin("/admin/students/stu_1");

    await onStudent();
    expect(screen.queryByText(/Film keys/)).not.toBeInTheDocument();
  });

  it("says nothing for a student who was watching normally", async () => {
    serve(student(enrolled));
    renderAdmin("/admin/students/stu_1");
    await onStudent();

    expect(screen.queryByText(/Film keys/)).not.toBeInTheDocument();
  });

  it("says what was counted when an account swept the course", async () => {
    serve(student(RUSHED));
    renderAdmin("/admin/students/stu_1");
    await onStudent();

    const note = await screen.findByText(/Film keys/);
    const block = note.closest("div")!;
    expect(block).toHaveTextContent("38 lessons of 42 lessons");
    expect(block).toHaveTextContent("asked for in a few minutes");
    // It says what was not done, so the owner is not left wondering.
    expect(block).toHaveTextContent("Nothing has been blocked");
  });

  /**
   * It reads as a measurement, not a verdict.
   *
   * The owner is the one who knows whether a student has a bad connection or
   * a second laptop; the page's job is the figure, not the accusation.
   */
  it("offers nothing to press and accuses nobody", async () => {
    serve(student(RUSHED));
    renderAdmin("/admin/students/stu_1");
    await onStudent();

    const block = (await screen.findByText(/Film keys/)).closest("div")!;
    expect(within(block).queryByRole("button")).not.toBeInTheDocument();
    expect(within(block).queryByRole("link")).not.toBeInTheDocument();
    expect(block.textContent ?? "").not.toMatch(/stealing|thief|piracy|fraud/i);
  });

  /** And it is nowhere near the buttons that take access away. */
  it("leaves the access buttons exactly as they were", async () => {
    serve(student(RUSHED));
    renderAdmin("/admin/students/stu_1");
    await onStudent();

    // The same two as on any enrolled student: nothing new appears because
    // of the note, and nothing is pre-selected.
    expect(screen.getByRole("button", { name: "Suspend" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Remove access" })).toBeEnabled();
  });
});
