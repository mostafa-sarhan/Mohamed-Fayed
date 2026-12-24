/**
 * Wording more than one dashboard page uses.
 *
 * English is the source of truth for every file in this folder: the types in
 * src/i18n/types.ts are taken from it with `typeof`, and each Arabic file
 * closes with `satisfies` the matching type. A key added here and forgotten
 * in ar/admin stops `npm run typecheck`.
 */
export const common = {
  /* -- the verbs, on buttons ---------------------------------------------- */
  save: "Save",
  saving: "Saving…",
  saved: "Saved",
  cancel: "Cancel",
  undo: "Undo",
  delete: "Delete",
  remove: "Remove",
  close: "Close",
  done: "Done",
  edit: "Edit",
  add: "Add",
  copy: "Copy",
  copied: "Copied",
  tryAgain: "Try again",
  retry: "Retry",

  /* -- what the page is doing --------------------------------------------- */
  loading: "Loading…",
  somethingWentWrong: "Something went wrong.",

  /* -- paging ------------------------------------------------------------- */
  pages: {
    label: "Pages",
    previous: "Previous",
    next: "Next",
    /** "Page 2 of 7". */
    position: (page: string, total: string) => `Page ${page} of ${total}`,
  },

  /** The ‹ › a row carries to say it opens. */
  open: "Open",

  /** A value the server has never been given. */
  /**
   * Money. The amount's digits are grouped the same way in both languages —
   * "2,500" — and only the currency moves: English puts it in front, Arabic
   * after, which is how the design writes it.
   */
  egp: "EGP",
  money: (amount: string, currency: string) => `${currency} ${amount}`,

  /**
   * The arrow on a "back" link, hidden from screen readers.
   *
   * In the dictionary because it points the way the reader came from, which
   * is the other way round in Arabic.
   */
  backArrow: "\u2190",
  notSet: "—",
};
