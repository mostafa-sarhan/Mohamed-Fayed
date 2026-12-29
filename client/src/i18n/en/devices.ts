/** The device limit page, and the device list on the account page. */
export const devices = {
  title: "Your devices",
  limitHeading: "You’re signed in on two devices",
  limitSubheading:
    "Your account can be open on two devices at a time. Sign out of one to continue on this device.",
  listHeading: "Your devices",
  loading: "Loading your devices…",

  /** "Last active 2 hours ago" — the relative part is formatted separately. */
  lastActive: (when: string) => `Last active ${when}`,
  /**
   * Under the device the server thinks is this browser, left behind.
   *
   * The commonest reason for meeting this screen is a cleared cookie, which
   * makes the same browser look like a new device — so one of the two in the
   * way is probably the person reading this.
   */
  probablyThis: "Probably this browser, signed in before",
  thisDevice: "This device",

  signOut: "Sign out",
  signOutNamed: (label: string) => `Sign out ${label}`,
  signingOut: "Signing out…",
  selected: "Selected",
  continueAction: "Sign out and continue",

  limitNote: "You can remove a device once every 7 days. If you’re stuck, message us on WhatsApp.",
  listNote: "You can be signed in on two devices. Removing one is possible once every 7 days.",
};
