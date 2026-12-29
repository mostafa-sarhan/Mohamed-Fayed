/**
 * The owner's door: sign-in, the setup link, and the pieces both use.
 *
 * Nothing behind the door is here — this is the part a person reads before
 * there is a session, which is also the part they may be reading in a
 * language they cannot change from anywhere else. Hence the switch in
 * `AdminLayout`.
 */
export const door = {
  /* -- signing in --------------------------------------------------------- */
  login: {
    title: "Sign in to your dashboard",
    subtitle: "For the course owner only.",

    email: "Email",
    emailPlaceholder: "you@example.com",
    password: "Password",
    passwordPlaceholder: "Your password",

    checking: "Checking…",
    continue: "Continue",

    /** Five wrong codes, and the challenge is over. */
    tooMany: "Too many wrong codes. Start again with your password.",

    code: {
      title: "Enter your code",
      /** "…the 6-digit code for Mohamed Fayed." */
      subtitle: (brand: string) => `Open your authenticator app and type the 6-digit code for ${brand}.`,
      label: "6-digit code",
      submit: "Verify and sign in",
      /** The arrow is part of it: "back" points the other way in Arabic. */
      back: "\u2190 Back",
      useRecovery: "Use a recovery code",
    },

    recovery: {
      title: "Use a recovery code",
      subtitle:
        "Enter one of the recovery codes you saved when you set up your dashboard. Each code works once.",
      label: "Recovery code",
      placeholder: "xxxx-xxxx",
      submit: "Sign in",
      useApp: "\u2190 Use your authenticator app",
      lostPhone:
        "Lost your phone? After you sign in, connect your new phone from Account → Security. That also gives you a fresh set of codes.",
    },
  },

  /* -- the server is not answering ---------------------------------------- */
  unreachable: {
    heading: "Can’t reach the server",
    body: "Check your connection and try again. You haven’t been signed out.",
    /** The same screen during setup, where the link is the thing at risk. */
    setupBody: "Check your connection and try again. Your setup link is still good.",
  },

  /* -- the setup link ----------------------------------------------------- */
  setup: {
    title: "Set up your dashboard",
    /** "Step 2 of 3". */
    step: (step: string, total: string) => `Step ${step} of ${total}`,

    expired: {
      title: "This link has expired",
      body: "Ask for a new setup link. They work once, for 30 minutes.",
      finishedLead: "Already finished?",
      signIn: "Sign in",
    },

    password: {
      title: "Choose a password",
      subtitle:
        "This account controls everything on the site, so use a long password you don’t use anywhere else.",
      label: "Password",
      /** "At least 12 characters". */
      placeholder: (min: string) => `At least ${min} characters`,
      confirmLabel: "Confirm password",
      confirmPlaceholder: "Type it again",
      mustMatch: "Both passwords must match.",
      saving: "Saving…",
      continue: "Continue",
      note: "This setup link works once, for 30 minutes.",
      rules: {
        label: "Password rules",
        /** "At least 12 characters". */
        longEnough: (min: string) => `At least ${min} characters`,
        impersonal: "Not your email or name",
        /** Read out before each rule, since a tick is not read out. */
        met: "Met: ",
        notMet: "Not met: ",
      },
    },

    authenticator: {
      title: "Connect your authenticator app",
      /** The phone leads with the link; the desktop leads with the QR code. */
      subtitlePhone: "Add this account to Google Authenticator or Microsoft Authenticator.",
      subtitleDesktop: "You’ll type a 6-digit code from this app every time you sign in.",

      openApp: "Open authenticator app",
      copyKey: "Copy key",
      showQr: "Show QR code",

      installTitle: "Install an authenticator app",
      installBody: "Google Authenticator or Microsoft Authenticator, free on iPhone and Android.",
      scanTitle: "Scan this code with the app",
      cantScan: "Can’t scan? Enter this key in the app instead:",

      enterPhone: "Then enter the code it shows",
      enterDesktop: "Enter the 6-digit code it shows",
      codeLabel: "6-digit code from the app",
      submit: "Verify and continue",

      /** The sheet behind "Show QR code", for a second device. */
      sheetTitle: "Scan from your other phone",
      sheetKeyLead: "Or type this key into the app",

      /** The key could not be put on the clipboard. */
      copyFailed: "Couldn’t copy. Select the key and copy it by hand.",

      /** A pending secret was replaced, and the owner's app holds the old one. */
      expiredQr:
        "This QR code expired, so here is a new one. Delete the old entry in your " +
        "authenticator app before you scan it \u2014 codes from the old entry will keep " +
        "being refused.",

      /** The QR image, and the key chip beside it. */
      qrAlt: "QR code for your authenticator app",
      copyShort: "Copy",
    },

    codes: {
      title: "Save your recovery codes",
      subtitle:
        "If you lose your phone, each code signs you in once. We’ll only show them now — keep them somewhere safe, away from your phone.",
      finish: "Finish setup",
    },
  },

  /* -- the ten codes, shown at setup and whenever they are replaced ------- */
  recoveryCodes: {
    copyAll: "Copy all",
    download: "Download .txt",
    copyFailed: "Couldn’t copy. Download the file instead, or write the codes down.",
    confirm: "I’ve saved these codes somewhere safe. I understand they won’t be shown again.",
    /** The browser's own "leave site?" prompt, where it still reads one. */
    leaveWarning:
      "Your recovery codes are on this page and will not be shown again. Save them first.",
    /** The downloaded file. The name stays Latin: it is a filename. */
    file: {
      /** "Mohamed Fayed — dashboard recovery codes". */
      heading: (brand: string) => `${brand} — dashboard recovery codes`,
      line1: "Each code signs you in once if you lose your phone.",
      line2: "Keep this file somewhere other than your phone.",
    },
  },
};
