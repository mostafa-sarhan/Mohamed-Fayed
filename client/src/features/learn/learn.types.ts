/**
 * What the student's course looks like, as the server sends it.
 *
 * Written out here rather than imported from the server: the two are separate
 * builds, and a shared type would be a shared build. The tests in
 * `tests/learn-contract.test.ts` are what keep the two honest.
 */

export type OutlineLesson = {
  id: string;
  title: string;
  durationSec: number | null;
  lastPositionSec: number;
  isCompleted: boolean;
};

export type OutlineModule = {
  id: string;
  title: string;
  description: string | null;
  lessons: OutlineLesson[];
};

export type Outline = {
  course: { id: string; title: string; subtitle: string | null };
  modules: OutlineModule[];
  progressPercent: number;
  lessonsTotal: number;
  lessonsCompleted: number;
  resumeLessonId: string | null;
};

export type LessonFile = {
  id: string;
  title: string;
  sizeBytes: number;
  originalName: string;
};

export type Lesson = {
  id: string;
  title: string;
  description: string | null;
  durationSec: number | null;
  moduleId: string;
  moduleTitle: string;
  lastPositionSec: number;
  isCompleted: boolean;
  files: LessonFile[];
  previousLessonId: string | null;
  nextLessonId: string | null;
};

/** What comes back from saving a position or pressing the finish button. */
export type Mark = { lastPositionSec: number; isCompleted: boolean };

export type StudentPayment = {
  id: string;
  courseTitle: string;
  amountCents: number;
  currency: string;
  provider: string;
  paidAt: string;
};
