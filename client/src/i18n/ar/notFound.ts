import type { NotFoundDict } from "../types";

/** الصفحة اللي مش موجودة. See ./en/notFound.ts for the shape. */
export const notFound = {
  title: "المشهد ده اتقص.",
  lead: "الصفحة مش موجودة، أو لينكها اتغير.",
  figure: "404",
  home: "ارجع للرئيسية",
  course: "شوف الكورس",
} satisfies NotFoundDict;
