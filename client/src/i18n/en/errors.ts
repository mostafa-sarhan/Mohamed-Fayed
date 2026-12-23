/**
 * What a refusal from the server says on screen.
 *
 * Keyed by the server's own error code. The server's message strings are
 * never shown: they are written for a developer reading a log, they can
 * change without warning, and one of them leaking whether an address has an
 * account would undo work the API does on purpose. The wording is the
 * client's, in the reader's language.
 */
export const errors = {
  generic: "Something went wrong. Please try again.",

  banners: {
    invalidCredentials: "Invalid email or password. Check them and try again.",
    registrationClosed: "Sign-up is closed right now.",
    accountSuspended: "This account is suspended. Contact us on WhatsApp.",
    rateLimited: "Too many attempts. Try again in a few minutes.",
    googleTokenInvalid: "Google sign-in didn't work. Try again or use your email.",
  },

  emailTaken: "An account with this email already exists.",

  /**
   * Shown when the server rejects a field that the client's own copy of the
   * rules let through — the two being out of step, or a request that never
   * went through the form.
   */
  fields: {
    name: "Use between 2 and 80 characters.",
    email: "Enter a valid email address.",
    password: "Use between 8 and 128 characters.",
  },

  devices: {
    challengeExpired: "That took too long. Please sign in again.",
    useLogout: "Use the sign-out button to end the session on this device.",
    notFound: "That device is already signed out.",
    whatsappHelp: "Message us on WhatsApp if you need help.",
    /** "You can change devices again on 28 December 2026." */
    cooldownOn: (date: string) => `You can change devices again on ${date}.`,
    cooldownSoon: "You can change devices again in a few days.",
  },
};
