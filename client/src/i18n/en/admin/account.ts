/**
 * The owner's own account: sign-in, two-step, devices, and the four dialogs
 * that change a credential.
 *
 * English is the source of truth. `../../ar/admin/account.ts` is its mirror,
 * and `tests/dictionaries.test.ts` holds the two to the same shape.
 *
 * Counts that can be one or many go through `counterFor`, because Arabic has
 * six plural forms where English has two and a `count === 1 ? … : …` in a
 * component can only ever serve the second of those.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const account = {
  title: "Account",
  subtitle: "Your sign-in and security.",
  dismissMessage: "Hide this message",

  profile: {
    title: "Profile",
    description: "Used to sign in to the dashboard.",
    name: "Name",
    email: "Email",
    password: "Password",
    /** Under "Password", when the day is known. */
    changedOn: (day: string) => `Changed ${day}`,
    changePassword: "Change password",
  },

  twoStep: {
    title: "Two-step sign-in",
    description: "A 6-digit code from your phone every time you sign in.",
    on: "On",
    /** Never a brand: the server is told a secret, never which app holds it. */
    app: "Authenticator app",
    connected: "Connected",
    connectedOn: (day: string) => `Connected ${day}`,
    newPhone: "Move to a new phone",
    recoveryCodes: "Recovery codes",
    codesLeft: (left: string, total: string) =>
      `${left} of ${total} left. Use one if you lose your phone.`,
    makeNewCodes: "Make new codes",
  },

  devices: {
    title: "Where you\u2019re signed in",
    description: "Each device stays signed in for 30 days. We email you when a new device signs in.",
    signOutEverywhere: "Sign out everywhere else",
    loading: "Loading your devices\u2026",
    thisDevice: "This device",
    /** "Signed in 21 Dec \u00b7 last seen an hour ago". */
    signedInOn: (day: string) => `Signed in ${day}`,
    recently: "recently",
    signOut: "Sign out",
    signingOut: "Signing out\u2026",
    wasSignedOut: (device: string) => `${device} was signed out.`,
    wasAlreadySignedOut: (device: string) => `${device} was already signed out.`,
    othersSignedOut: (n: number) =>
      count(n, {
        one: "1 other device was signed out.",
        other: "{n} other devices were signed out.",
      }),
  },

  changePassword: {
    title: "Change password",
    current: "Current password",
    next: "New password",
    code: "Code from your authenticator app",
    pending: "Changing\u2026",
    note: "Every other device will be signed out.",
    done: "Your password was changed.",
    doneAndSignedOut: (n: number) =>
      count(n, {
        one: "Your password was changed, and 1 other device was signed out.",
        other: "Your password was changed, and {n} other devices were signed out.",
      }),
  },

  newCodes: {
    askTitle: "Make new codes",
    askNote: "Your current recovery codes will stop working, including any you have written down.",
    code: "Code from your authenticator app",
    pending: "Making\u2026",
    submit: "Make new codes",
    shownTitle: "Your new recovery codes",
    shownBody:
      "Your old codes no longer work. Each of these signs you in once if you lose your phone.",
    done: "Your new recovery codes are ready.",
  },

  signOutEverywhere: {
    title: "Sign out everywhere else?",
    body: (devices: string) =>
      `${devices} will be signed out of the dashboard. This one stays signed in. Anyone using ` +
      "those devices will need the password and a code to get back in.",
    /** Reads into `body` above, which is why it is a phrase and not a sentence. */
    devices: (n: number) =>
      count(n, { one: "1 other device", other: "{n} other devices" }),
    pending: "Signing out\u2026",
    submit: "Sign out everywhere else",
  },

  newPhone: {
    startTitle: "Move to a new phone",
    password: "Your password",
    code: "Code from your current app",
    startNote:
      "Your old phone keeps working until the new one is set up. Your recovery codes " +
      "don\u2019t change.",
    scanTitle: "Scan with your new phone",
    cantScan: "Can\u2019t scan? Enter this key in the app instead:",
    newCode: "Code from the new app",
    finish: "Finish",
    confirmNote:
      "Your old phone keeps working until you finish. When you do, it stops working and every " +
      "other signed-in device is signed out \u2014 in case the old phone is the one you lost. " +
      "Your recovery codes don\u2019t change.",
    done: "Your new phone is set up. Use it the next time you sign in.",
    doneAndSignedOut: (n: number) =>
      count(n, {
        one:
          "Your new phone is set up, and 1 other device was signed out. Use the new phone the " +
          "next time you sign in.",
        other:
          "Your new phone is set up, and {n} other devices were signed out. Use the new phone " +
          "the next time you sign in.",
      }),
  },

  /** The switch between the two ways of giving a code, and the recovery field. */
  codeField: {
    useApp: "Use your authenticator app",
    useRecovery: "Use a recovery code instead",
    recoveryLabel: "Recovery code",
    recoveryPlaceholder: "xxxx-xxxx",
  },
};
