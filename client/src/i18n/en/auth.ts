/** Signing in, signing up, and the three pages reached from a link in an inbox. */
export const auth = {
  /** The quiet way off the auth pages, back to the public site. */
  backToSignIn: "Back to sign in",

  /** Between the Google button and the email form. */
  or: "or with email",
  continueWithGoogle: "Continue with Google",

  /**
   * The film beside the form on a wide screen. Alt text rather than a
   * caption: the words are drawn over it, and a screen reader is given the
   * same sentence once, not twice.
   */
  panel: {
    heading: "From your first idea to your first client.",
    lead: "The course on making commercials with AI.",
    alt: "A perfume bottle lit on a table at sunset.",
  },

  /**
   * The three steps across the top of sign-up and confirm. The payment step
   * is in the approved design and is where the next stage lands.
   */
  steps: {
    label: "Where you are",
    account: "Account",
    payment: "Payment",
    course: "Course",
  },

  fields: {
    name: "Full name",
    email: "Email",
    emailPlaceholder: "you@example.com",
    password: "Password",
    passwordPlaceholder: "••••••••",
    newPassword: "New password",
    passwordMinPlaceholder: "At least 8 characters",
    passwordHint: "Use at least 8 characters.",
    forgot: "Forgot password?",
  },

  /**
   * What the form itself says about a value before the server sees it. The
   * server's own refusals live in errors.ts.
   */
  validation: {
    emailRequired: "Enter your email address.",
    emailInvalid: "Enter a valid email address.",
    passwordRequired: "Enter your password.",
    passwordTooShort: "Use at least 8 characters.",
    passwordTooLong: "Use at most 128 characters.",
  },

  signIn: {
    title: "Sign in",
    heading: "Welcome back.",
    subheading: "Sign in and carry on where you stopped.",
    submit: "Sign in",
    pending: "Signing in…",
    noAccount: "New here?",
    createAccount: "Create an account",
  },

  signUp: {
    title: "Create account",
    heading: "Create your account.",
    subheading: "One minute, then straight to payment.",
    submit: "Create account",
    pending: "Creating account…",
    signInInstead: "Sign in instead",
    haveAccount: "Already have an account?",
    signIn: "Sign in",
    /** The small print under the button. The two link labels are separate keys. */
    termsLead: "By creating an account you agree to the",
    termsAnd: "and",
    termsTail: ".",
    terms: "Terms",
    privacy: "Privacy policy",
  },

  forgot: {
    title: "Forgot password",
    heading: "Forgot your password?",
    subheading: "Enter the email you signed up with and we’ll send you a link to choose a new one.",
    submit: "Send reset link",
    pending: "Sending…",
    sentHeading: "Check your email",
    /** The address is rendered separately, so it can be isolated from the text around it. */
    sentLead: "If an account exists for",
    sentTail: "you’ll get a link in a few minutes. It works for 30 minutes.",
    note: "Can’t find it? Check your spam folder, or make sure you typed the email you signed up with.",
    resend: "Resend link",
    resendIn: (seconds: string) => `Resend in ${seconds}s`,
  },

  reset: {
    title: "Choose a new password",
    heading: "Choose a new password",
    forLead: "For",
    subheading: "You’ll be signed out of all your devices.",
    submit: "Save new password",
    pending: "Saving…",
    doneHeading: "Password changed",
    doneSubheading: "You’ve been signed out of all your devices. Sign in with your new password.",
    doneAction: "Sign in",
    expiredHeading: "This link has expired",
    expiredSubheading:
      "Reset links work for 30 minutes and only once. Ask for a new one and use it straight away.",
    expiredAction: "Send a new link",
  },

  /**
   * The waiting room: the account exists and the email is on its way.
   *
   * Its own page, because somebody leaves it to open their inbox and this tab
   * has to be here when the other one confirms.
   */
  confirm: {
    title: "Check your email",
    heading: "Check your email.",
    /** The address is rendered on its own, isolated from the text around it. */
    sentTo: "We sent a confirmation to",
    /** The preview of the message itself, as in the design. */
    mail: {
      from: "Mohamed Fayed",
      when: "now",
      subject: "Confirm your email to continue",
      body: "One tap and you are back at payment.",
      action: "Confirm email",
    },
    checking: "Waiting for you to confirm…",
    resend: "Nothing arrived? Send it again.",
    resendIn: (seconds: string) => `Nothing arrived? Send it again in ${seconds}s.`,
    resent: "Sent. Check your inbox, and your spam folder.",
    resendFailed: "That didn’t send. Try again in a moment.",
    wrongEmail: "Wrong email?",
    confirmed: "Confirmed — taking you on.",
  },

  verify: {
    title: "Confirm your email",
    working: "Confirming your email…",
    doneHeading: "Email confirmed",
    doneLead: "Thanks,",
    doneTail: "is confirmed. You can enrol in the course now.",
    expiredHeading: "This link doesn’t work any more",
    expiredSubheading: "Confirmation links work for 24 hours and only once. Send yourself a new one.",
    resend: "Send a new link",
    resentIn: (seconds: string) => `Sent — try again in ${seconds}s`,
    goToSite: "Go to the site",
  },

  /** The strip under the bar for an address that is not confirmed yet. */
  confirmBar: {
    lead: "Confirm your email. We sent a link to",
    tail: ".",
    /** Said here too, because this strip is on every page and the box is not. */
    spam: "Not in your inbox? Look in Spam.",
    resend: "Resend link",
    sent: "Sent ✓",
    tryLater: "Try again later",
    failed: "Didn’t send",
  },

  /**
   * The box raised once for each confirmation email, before anybody has had
   * time to go looking in the wrong place.
   *
   * It asks for the one action that fixes this for good: marking the message
   * as wanted, so the next one — a password reset, a receipt — is not filed
   * away too.
   */
  spamNotice: {
    title: "We’ve sent your confirmation email",
    /** The address is rendered on its own, isolated from the text around it. */
    sentTo: "Sent to",
    body:
      "Open the email and tap the link. If it is not in your inbox, open Spam and " +
      "press “Not spam” so our messages reach you from now on.",
    understood: "Got it",
    resend: "Send it again",
    sent: "Sent ✓",
    failed: "That did not send. Try again in a moment.",
    wrong: "Wrong email?",
  },
};
