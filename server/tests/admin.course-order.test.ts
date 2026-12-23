/**
 * Arranging the course.
 *
 * Order is the part of this section most likely to go quietly wrong: two
 * tabs, a slow connection, a drag that fires twice, a lesson added while
 * somebody is dragging. Every one of those ends with positions that repeat or
 * an order nobody chose, and none of them announces itself.
 *
 * So the endpoint takes the whole shape and writes it or refuses it.
 */
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { resetRateLimits } from "../src/middlewares/rate-limit.js";
import {
  adminCookies,
  clearFakeMailer,
  createCourse,
  createLesson,
  createModule,
  errorOf,
  type OwnerAccount,
  resetDatabase,
  settleEmail,
  setUpOwner,
} from "./setup/helpers.js";

let owner: OwnerAccount;
let cookies: string;

beforeEach(async () => {
  await resetDatabase();
  await resetRateLimits();
  owner = await setUpOwner();
  cookies = await adminCookies(owner);
});

afterEach(async () => {
  await settleEmail();
  clearFakeMailer();
});

const post = (path: string) => request(app).post(`/api/admin/course${path}`).set("Cookie", cookies);
const del = (path: string) => request(app).delete(`/api/admin/course${path}`).set("Cookie", cookies);

const order = (modules: { id: string; lessonIds: string[] }[]) =>
  request(app).put("/api/admin/course/order").set("Cookie", cookies).send({ modules });

/** Two modules of two lessons each, which is enough to get everything wrong. */
async function aCourse() {
  const course = await createCourse();
  const one = await createModule(course.id, "One", 0);
  const two = await createModule(course.id, "Two", 1);
  const a = await createLesson(one.id, "A", 0);
  const b = await createLesson(one.id, "B", 1);
  const c = await createLesson(two.id, "C", 0);
  const d = await createLesson(two.id, "D", 1);
  return { course, one, two, a, b, c, d };
}

async function currentShape() {
  const modules = await prisma.module.findMany({
    orderBy: { position: "asc" },
    select: { title: true, position: true, lessons: { orderBy: { position: "asc" }, select: { title: true, position: true } } },
  });
  return modules.map((m) => ({
    title: m.title,
    position: m.position,
    lessons: m.lessons.map((l) => `${l.title}@${String(l.position)}`),
  }));
}

describe("saving the order", () => {
  it("writes modules and lessons from zero, in the order sent", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    const res = await order([
      { id: two.id, lessonIds: [d.id, c.id] },
      { id: one.id, lessonIds: [b.id, a.id] },
    ]);

    expect(res.status).toBe(200);
    expect(await currentShape()).toEqual([
      { title: "Two", position: 0, lessons: ["D@0", "C@1"] },
      { title: "One", position: 1, lessons: ["B@0", "A@1"] },
    ]);
  });

  it("moves a lesson between modules", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    await order([
      { id: one.id, lessonIds: [a.id] },
      { id: two.id, lessonIds: [c.id, b.id, d.id] },
    ]);

    expect(await currentShape()).toEqual([
      { title: "One", position: 0, lessons: ["A@0"] },
      { title: "Two", position: 1, lessons: ["C@0", "B@1", "D@2"] },
    ]);
  });

  it("empties a module without complaining", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    const res = await order([
      { id: one.id, lessonIds: [] },
      { id: two.id, lessonIds: [c.id, d.id, a.id, b.id] },
    ]);

    expect(res.status).toBe(200);
    expect(await currentShape()).toEqual([
      { title: "One", position: 0, lessons: [] },
      { title: "Two", position: 1, lessons: ["C@0", "D@1", "A@2", "B@3"] },
    ]);
  });
});

describe("an order that does not describe this course", () => {
  async function refuses(
    name: string,
    build: (c: Awaited<ReturnType<typeof aCourse>>) => { id: string; lessonIds: string[] }[],
  ) {
    const course = await aCourse();
    const before = await currentShape();

    const res = await order(build(course));

    expect(`${name}: ${String(res.status)}`).toBe(`${name}: 409`);
    expect(errorOf(res).code).toBe("COURSE_CHANGED");
    // And nothing moved.
    expect(await currentShape()).toEqual(before);
  }

  it("refuses a missing lesson", async () => {
    await refuses("missing lesson", ({ one, two, a, c, d }) => [
      { id: one.id, lessonIds: [a.id] },
      { id: two.id, lessonIds: [c.id, d.id] },
    ]);
  });

  it("refuses an extra lesson id", async () => {
    await refuses("extra lesson", ({ one, two, a, b, c, d }) => [
      { id: one.id, lessonIds: [a.id, b.id, "a-lesson-that-is-not-there"] },
      { id: two.id, lessonIds: [c.id, d.id] },
    ]);
  });

  it("refuses a repeated lesson id", async () => {
    await refuses("repeated lesson", ({ one, two, a, b, c }) => [
      { id: one.id, lessonIds: [a.id, b.id] },
      { id: two.id, lessonIds: [c.id, a.id] },
    ]);
  });

  it("refuses a missing module", async () => {
    await refuses("missing module", ({ one, a, b, c, d }) => [
      { id: one.id, lessonIds: [a.id, b.id, c.id, d.id] },
    ]);
  });

  it("refuses a repeated module id", async () => {
    await refuses("repeated module", ({ one, a, b, c, d }) => [
      { id: one.id, lessonIds: [a.id, b.id] },
      { id: one.id, lessonIds: [c.id, d.id] },
    ]);
  });

  /** Ids from another course are the same answer: this is not your course. */
  it("refuses ids belonging to another course", async () => {
    const course = await aCourse();
    const elsewhere = await prisma.course.create({
      data: { slug: "another", title: "Another", priceCents: 1 },
    });
    const theirModule = await createModule(elsewhere.id, "Theirs", 0);
    const theirLesson = await createLesson(theirModule.id, "Theirs", 0);

    // Taken with the other course already in place, so this compares like
    // with like: the question is whether ours moved, not how many rows exist.
    const before = await currentShape();

    const res = await order([
      { id: course.one.id, lessonIds: [course.a.id, course.b.id] },
      { id: course.two.id, lessonIds: [course.c.id, course.d.id] },
      { id: theirModule.id, lessonIds: [theirLesson.id] },
    ]);

    expect(res.status).toBe(409);
    expect(await currentShape()).toEqual(before);
  });

  /**
   * The case this endpoint exists for: the page arranged a list that is no
   * longer the list. Writing it would silently move the lesson that was added
   * while the owner was dragging.
   */
  it("refuses an order based on a list from before a lesson was added", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    // Another tab adds a lesson.
    const added = await post("/lessons").send({ moduleId: one.id, title: "Added meanwhile" });
    expect(added.status).toBe(201);

    const res = await order([
      { id: two.id, lessonIds: [c.id, d.id] },
      { id: one.id, lessonIds: [b.id, a.id] },
    ]);

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("COURSE_CHANGED");
    // The arrangement was refused outright: the modules did not swap.
    const shape = await currentShape();
    expect(shape[0]!.title).toBe("One");
  });

  it("refuses an order based on a list from before a module was deleted", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    // Empty the second module and delete it, as another tab would.
    await order([
      { id: one.id, lessonIds: [a.id, b.id, c.id, d.id] },
      { id: two.id, lessonIds: [] },
    ]);
    expect((await del(`/modules/${two.id}`)).status).toBe(200);

    const res = await order([
      { id: one.id, lessonIds: [a.id, b.id] },
      { id: two.id, lessonIds: [c.id, d.id] },
    ]);

    expect(res.status).toBe(409);
  });
});

describe("two writers at once", () => {
  /**
   * Both orders are complete and legal on their own. They must not interleave
   * into a third order that neither asked for, and they must not leave two
   * rows claiming the same position.
   */
  it("lets two reorders through one at a time, and ends in one of them", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    const first = [
      { id: one.id, lessonIds: [a.id, b.id] },
      { id: two.id, lessonIds: [c.id, d.id] },
    ];
    const second = [
      { id: two.id, lessonIds: [d.id, c.id] },
      { id: one.id, lessonIds: [b.id, a.id] },
    ];

    const [x, y] = await Promise.all([order(first), order(second)]);
    expect([x.status, y.status]).toEqual([200, 200]);

    const shape = await currentShape();
    // Whichever won, the result is one of the two, not a mixture.
    const asFirst = [
      { title: "One", position: 0, lessons: ["A@0", "B@1"] },
      { title: "Two", position: 1, lessons: ["C@0", "D@1"] },
    ];
    const asSecond = [
      { title: "Two", position: 0, lessons: ["D@0", "C@1"] },
      { title: "One", position: 1, lessons: ["B@0", "A@1"] },
    ];
    expect([asFirst, asSecond]).toContainEqual(shape);
  });

  /**
   * A create and a reorder racing. Either the create lands first and the
   * reorder is refused as stale, or the reorder lands first and the create
   * appends after it. What must not happen is two lessons at the same
   * position.
   */
  it("never leaves two lessons at the same position when a create races a reorder", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    const [created, reordered] = await Promise.all([
      post("/lessons").send({ moduleId: one.id, title: "Racing" }),
      order([
        { id: two.id, lessonIds: [d.id, c.id] },
        { id: one.id, lessonIds: [b.id, a.id] },
      ]),
    ]);

    expect(created.status).toBe(201);
    expect([200, 409]).toContain(reordered.status);

    for (const module of await prisma.module.findMany({ select: { id: true } })) {
      const positions = (
        await prisma.lesson.findMany({ where: { moduleId: module.id }, select: { position: true } })
      ).map((l) => l.position);
      expect(new Set(positions).size).toBe(positions.length);
    }
  });

  it("never leaves two modules at the same position when creates race", async () => {
    await createCourse();

    await Promise.all([
      post("/modules").send({ title: "One" }),
      post("/modules").send({ title: "Two" }),
      post("/modules").send({ title: "Three" }),
    ]);

    const positions = (await prisma.module.findMany({ select: { position: true } })).map(
      (m) => m.position,
    );
    expect(positions.toSorted((x, y) => x - y)).toEqual([0, 1, 2]);
  });

  it("writes nothing at all when the order is refused", async () => {
    const { one, two, a, b, c } = await aCourse();
    const before = await currentShape();

    // The first module in the list is legal; the second is not. Nothing from
    // either may be written.
    await order([
      { id: one.id, lessonIds: [b.id, a.id] },
      { id: two.id, lessonIds: [c.id] },
    ]);

    expect(await currentShape()).toEqual(before);
  });
});

describe("the order endpoint's own rules", () => {
  it("needs a course", async () => {
    const res = await order([]);
    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("NO_COURSE");
  });

  it("refuses an unknown field", async () => {
    const { one, a, b } = await aCourse();
    const res = await request(app)
      .put("/api/admin/course/order")
      .set("Cookie", cookies)
      .send({ modules: [{ id: one.id, lessonIds: [a.id, b.id], title: "nope" }] });

    expect(res.status).toBe(422);
  });

  it("returns the course in its new order, so the page need not ask again", async () => {
    const { one, two, a, b, c, d } = await aCourse();

    const res = await order([
      { id: two.id, lessonIds: [d.id, c.id] },
      { id: one.id, lessonIds: [b.id, a.id] },
    ]);

    const body = res.body as { modules: { title: string; lessons: { title: string }[] }[] };
    expect(body.modules.map((m) => m.title)).toEqual(["Two", "One"]);
    expect(body.modules[0]!.lessons.map((l) => l.title)).toEqual(["D", "C"]);
  });
});
