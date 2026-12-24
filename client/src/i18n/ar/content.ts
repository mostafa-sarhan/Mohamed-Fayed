import type { ContentDict } from "../types";

/** محتوى الكورس كامل. See ./en/content.ts for the shape and the rules. */
export const content = {
  meta: {
    title: "محتوى الكورس",
    description:
      "كل وحدة في الكورس وكل درس جواها، وطوله — والدروس اللي تقدر تتفرج عليها مجانًا.",
  },

  heading: "محتوى الكورس.",

  summary: (
    modules: number,
    modulesText: string,
    lessons: number,
    lessonsText: string,
    time: string,
  ) =>
    `${modulesText} ${
      modules === 1 ? "وحدة" : modules === 2 ? "وحدتين" : modules <= 10 ? "وحدات" : "وحدة"
    }، ${lessonsText} ${
      lessons === 1 ? "درس" : lessons === 2 ? "درسين" : lessons <= 10 ? "دروس" : "درس"
    }، ${time}`,

  summaryModulesOnly: (modules: number, modulesText: string) =>
    `${modulesText} ${
      modules === 1 ? "وحدة" : modules === 2 ? "وحدتين" : modules <= 10 ? "وحدات" : "وحدة"
    }`,

  hoursAndMinutes: (
    hours: number,
    hoursText: string,
    minutes: number,
    minutesText: string,
  ) =>
    `${hoursText} ${
      hours === 1 ? "ساعة" : hours === 2 ? "ساعتين" : hours <= 10 ? "ساعات" : "ساعة"
    } و${minutesText} ${
      minutes === 1 ? "دقيقة" : minutes === 2 ? "دقيقتين" : minutes <= 10 ? "دقايق" : "دقيقة"
    }`,
  hours: (hours: number, hoursText: string) =>
    `${hoursText} ${
      hours === 1 ? "ساعة" : hours === 2 ? "ساعتين" : hours <= 10 ? "ساعات" : "ساعة"
    }`,
  minutes: (minutes: number, minutesText: string) =>
    `${minutesText} ${
      minutes === 1 ? "دقيقة" : minutes === 2 ? "دقيقتين" : minutes <= 10 ? "دقايق" : "دقيقة"
    }`,

  marks: {
    locked: "مقفول، بيتفتح مع الكورس",
    free: "مجاني، شغّل",
    play: "شغّل",
    done: "خلصته",
  },

  freeWord: "مجاني",

  row: (number: string, title: string, mark: string) => `${number}. ${title}, ${mark}`,

  end: {
    heading: "عايز تفتح الكورس كله؟",
    detail: "بتدفع مرة واحدة، والدروس معاك مدى الحياة.",
    join: "انضم للكورس",
  },

  empty: {
    heading: "الدروس لسه مش متسجلة.",
    detail: "صفحة الكورس فيها اللي موجود، والوحدات اللي بيغطيها.",
    back: "روح لصفحة الكورس",
  },

  loading: "بنحمّل محتوى الكورس",
} satisfies ContentDict;
