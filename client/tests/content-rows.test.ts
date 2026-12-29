import { describe, expect, it } from "vitest";
import { buildModules, lockedStill, moduleFromHash } from "../src/features/content/rows";
import { ar } from "../src/i18n/ar";
import { en } from "../src/i18n/en";
import type { WayModule } from "../src/features/course/use-outline";
import { OUTLINE } from "./helpers/course";

/**
 * Which mark a lesson gets on the content page, and where its row goes.
 *
 * This is the whole of the page's judgement, so it is tested here rather than
 * through a rendered page: the rendering is one `className` and one label
 * away from this answer, and the cases worth being sure about — access taken
 * away, a module with nothing published in it, a student who has finished
 * none of it — are a line each here and a whole mounted page each there.
 *
 * The rule underneath every one of them: the padlock is a picture. Nothing
 * here opens a film; a locked row is a link to the join page, and what
 * keeps a lesson shut is the server.
 */

const MODULES: WayModule[] = OUTLINE.modules.map((module) => ({
  key: module.id,
  title: module.title,
  summary: module.description,
  lessons: module.lessons,
}));

const PAY = "/en/join";

function build({
  modules = MODULES,
  enrolled = false,
  completed = new Set<string>(),
}: {
  modules?: WayModule[];
  enrolled?: boolean;
  completed?: ReadonlySet<string>;
} = {}) {
  return buildModules({
    modules,
    enrolled,
    completed,
    lockedHref: PAY,
    lessonHref: (id) => `/en/learn/${id}`,
  });
}

/** Every row of every module, flattened, in the order the page draws them. */
function allRows(modules: ReturnType<typeof build>) {
  return modules.flatMap((module) => module.rows);
}

describe("the lesson numbers", () => {
  it("run on through the whole course, not from 1 in each module", () => {
    const rows = allRows(build());
    expect(rows.map((row) => row.number)).toEqual([1, 2, 3, 4, 5]);
    // The fourth lesson is the first of the second module, and it is 4.
    expect(rows[3]?.lesson.id).toBe("l4");
  });

  it("are not disturbed by a module with nothing in it", () => {
    const withEmpty: WayModule[] = [
      MODULES[0]!,
      { key: "empty", title: "Filmed, not published", summary: "Coming next.", lessons: [] },
      MODULES[1]!,
    ];
    const built = build({ modules: withEmpty });

    expect(built[1]?.rows).toHaveLength(0);
    // The empty module keeps its name and its sentence, and takes no number.
    expect(built[1]?.title).toBe("Filmed, not published");
    expect(built[1]?.summary).toBe("Coming next.");
    expect(allRows(built).map((row) => row.number)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("somebody who has not bought the course", () => {
  it("gets a lock on a paid lesson, pointing at the join page", () => {
    const rows = allRows(build());
    const paid = rows.filter((row) => !row.lesson.isFree);

    expect(paid).not.toHaveLength(0);
    for (const row of paid) {
      expect(row.mark).toBe("locked");
      expect(row.href).toBe(PAY);
    }
  });

  it("gets a play mark on a free lesson, which plays where it is", () => {
    const rows = allRows(build());
    const free = rows.filter((row) => row.lesson.isFree);

    expect(free).toHaveLength(2);
    for (const row of free) {
      expect(row.mark).toBe("free");
      expect(row.href).toBeNull();
    }
  });

  it("never gets a row pointing into the course itself", () => {
    for (const row of allRows(build())) {
      expect(row.href ?? "").not.toContain("/learn/");
    }
  });
});

describe("a student who has the course", () => {
  it("gets no locks at all, on any lesson", () => {
    const rows = allRows(build({ enrolled: true }));
    expect(rows.map((row) => row.mark)).not.toContain("locked");
  });

  it("gets a tick on what he finished and a play mark on the rest", () => {
    const built = build({ enrolled: true, completed: new Set(["l1", "l4"]) });
    const rows = allRows(built);

    expect(rows.map((row) => [row.lesson.id, row.mark])).toEqual([
      ["l1", "done"],
      ["l2", "play"],
      ["l3", "play"],
      ["l4", "done"],
      ["l5", "play"],
    ]);
  });

  it("has every row open its own lesson", () => {
    for (const row of allRows(build({ enrolled: true }))) {
      expect(row.href).toBe(`/en/learn/${row.lesson.id}`);
    }
  });

  it("gets play marks, not ticks, before he has finished anything", () => {
    const rows = allRows(build({ enrolled: true }));
    expect(rows.every((row) => row.mark === "play")).toBe(true);
  });
});

describe("access taken away", () => {
  /*
   * A refund, a suspension, or an enrolment that simply ended.
   *
   * The page reads `enrolled` from the session on every render, so this is
   * the same list of modules built twice. Every lock has to come back, and
   * every row that pointed into the course has to stop pointing there — the
   * second is what matters, because a row that still linked to a lesson
   * would be an invitation to a film the server is about to refuse.
   */
  it("puts every lock back and stops linking into the course", () => {
    const had = allRows(build({ enrolled: true, completed: new Set(["l1", "l3"]) }));
    expect(had.map((row) => row.mark)).toEqual(["done", "play", "done", "play", "play"]);

    const lost = allRows(build({ enrolled: false, completed: new Set(["l1", "l3"]) }));
    expect(lost.map((row) => row.mark)).toEqual(["free", "free", "locked", "locked", "locked"]);
    for (const row of lost) {
      expect(row.href ?? "").not.toContain("/learn/");
    }
  });
});

describe("a course with nothing published", () => {
  it("builds no rows, and does not fall over", () => {
    const built = build({
      modules: [{ key: "m1", title: "Introduction", summary: null, lessons: [] }],
    });
    expect(built).toHaveLength(1);
    expect(built[0]?.rows).toEqual([]);
  });
});

describe("a module's own line", () => {
  it("counts the free lessons and adds up the lengths it knows", () => {
    const [first, second] = build();
    expect(first?.free).toBe(2);
    expect(first?.seconds).toBe(1547);
    // One of the two has no length yet; the other still counts.
    expect(second?.free).toBe(0);
    expect(second?.seconds).toBe(1200);
  });

  it("offers a student nothing for free: all of it is his", () => {
    expect(build({ enrolled: true }).every((module) => module.free === 0)).toBe(true);
  });
});

describe("the picture behind a lock", () => {
  it("is one of the home page's own, and never the lesson's", () => {
    for (let index = 0; index < 30; index += 1) {
      expect(lockedStill(index)).toMatch(/^\/home\/work-[1-7]\.jpg$/u);
    }
  });
});

describe("an address that names a module", () => {
  it("is read when the module exists, and ignored when it does not", () => {
    expect(moduleFromHash("#m0", 8)).toBe(0);
    expect(moduleFromHash("#m7", 8)).toBe(7);
    for (const hash of ["", "#m8", "#m", "#m-1", "#m1x", "#lessons"]) {
      expect(moduleFromHash(hash, 8)).toBeNull();
    }
  });
});

describe("the sentence under the heading, in Arabic", () => {
  /*
   * Arabic counts in four forms, and one and two name themselves: "ساعتين"
   * is two hours, and "2 ساعتين" is two two-hours. The first draft of this
   * dictionary printed the figure beside every form, which read correctly
   * for 5 and wrongly for 1 and 2 — and the course this page describes is
   * about three hours long, so the wrong case was the one on the screen.
   */
  it("names one and two without the figure, and counts from three up", () => {
    expect(ar.content.hours(1, "1")).toBe("ساعة");
    expect(ar.content.hours(2, "2")).toBe("ساعتين");
    expect(ar.content.hours(6, "6")).toBe("6 ساعات");
    expect(ar.content.hours(12, "12")).toBe("12 ساعة");

    expect(ar.content.minutes(2, "2")).toBe("دقيقتين");
    expect(ar.content.minutes(44, "44")).toBe("44 دقيقة");

    expect(ar.content.hoursAndMinutes(2, "2", 56, "56")).toBe("ساعتين و56 دقيقة");
    expect(ar.content.hoursAndMinutes(6, "6", 14, "14")).toBe("6 ساعات و14 دقيقة");
  });

  it("counts modules and lessons the same way", () => {
    expect(ar.content.summary(5, "5", 17, "17", "ساعتين و56 دقيقة")).toBe(
      "5 وحدات، 17 درس، ساعتين و56 دقيقة",
    );
    expect(ar.content.summaryModulesOnly(2, "2")).toBe("وحدتين");
    expect(ar.content.summaryModulesOnly(1, "1")).toBe("وحدة واحدة");
  });

  it("says in English what English says", () => {
    expect(en.content.hoursAndMinutes(1, "1", 1, "1")).toBe("1 hour 1 minute");
    expect(en.content.hoursAndMinutes(6, "6", 44, "44")).toBe("6 hours 44 minutes");
    expect(en.content.summary(1, "1", 1, "1", "8 minutes")).toBe("1 module, 1 lesson, 8 minutes");
  });
});
