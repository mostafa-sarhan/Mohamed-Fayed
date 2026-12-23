/** Signing in, signing up, and the three pages reached from a link in an inbox. */
export const auth = {
  /** The quiet way off the auth pages, back to the public site. */
  backToSite: "Back to site",
  backToSignIn: "Back to sign in",

  /** Between the Google button and the email form. */
  or: "or",
  continueWithGoogle: "Continue with Google",

  fields: {
    name: "Full name",
    namePlaceholder: "Your name",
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
    nameTooShort: "Use at least 2 characters.",
    nameTooLong: "Use at most 80 characters.",
    passwordTooShort: "Use at least 8 characters.",
    passwordTooLong: "Use at most 128 characters.",
  },

  signIn: {
    title: "Sign in",
    heading: "Welcome back",
    subheading: "Sign in to continue your course.",
    submit: "Sign in",
    pending: "Signing in…",
    noAccount: "New here?",
    createAccount: "Create an account",
  },

  signUp: {
    title: "Create account",
    heading: "Create your account",
    subheading: "One account for the course, on up to two devices.",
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
    lead: "Confirm your email to enrol. We sent a link to",
    tail: ".",
    resend: "Resend link",
    sent: "Sent ✓",
    tryLater: "Try again later",
    failed: "Didn’t send",
  },
};
