import type { MailLang } from "./mail-language.js";

/**
 * Every word these messages say, in both languages.
 *
 * Kept away from the code that assembles them for the same reason the pages'
 * words are: this is the part somebody edits without wanting to read a
 * template, and a sentence should not have to be found inside a table of
 * inline styles to be changed.
 *
 * Word for word from pages-design/emails. English is the shape; Arabic
 * closes with `satisfies` the type taken from it, so a sentence added to one
 * and forgotten in the other stops the typecheck rather than reaching an
 * inbox as the wrong language.
 */

const en = {
  /**
   * The course owner's name, as it is written in this language.
   *
   * A literal here rather than `env.APP_NAME`, which the rest of the server
   * uses. The server carries one name and the design writes two — "محمد
   * فايد" on an Arabic message, "Mohamed Fayed" on an English one — because
   * a person's name in Arabic is not a transliteration of itself, and the
   * site's own pages already show both from its dictionaries. Making this
   * follow the environment would need a second variable, which is a change
   * to the config this stage is not making; it is two lines to swap when
   * somebody adds one.
   */
  brand: "Mohamed Fayed",

  /* -- the student's two ------------------------------------------------- */
  confirm: {
    subject: "Confirm your email",
    preheader: "One press and you can carry on.",
    heading: "Confirm your email",
    body: "Press the button so we know this address is yours, then carry on to the course.",
    action: "Confirm email",
    smallprint: "The link works for 24 hours.",
    footer:
      "You got this because someone made an account with this address. If it was not you, ignore it.",
  },
  reset: {
    subject: "Choose a new password",
    preheader: "Pick a new password for your account.",
    heading: "Choose a new password",
    body: "We got a request to change the password on your account. Press the button to pick a new one.",
    action: "Choose a new password",
    smallprint:
      "The link works for 30 minutes and only once. Afterwards you will be signed out of all your devices.",
    footer: "If you did not ask for this, ignore it. Your password stays the same.",
  },

  /**
   * Sent when Google is linked to an account that had a password.
   *
   * The password is gone by the time this arrives, so the message's job is
   * to say so plainly and point at the one way back to having one. It reads
   * as a notice and not a warning: for most people the sign-in that caused
   * it was their own.
   */
  googleLinked: {
    subject: "You can now sign in with Google",
    preheader: "Your password has been removed.",
    heading: "You can now sign in with Google",
    body: "You just signed in with Google for the first time, so that is how you sign in from now on. The password that was on this account has been removed, and any other device it was signed in on has been signed out.",
    action: "Go to the site",
    smallprint:
      "Want a password as well? Use \u201CForgot your password?\u201D on the sign-in page to set a new one.",
    footer:
      "If this was not you, someone else has reached your Google account. Set a new password straight away with \u201CForgot your password?\u201D, and secure your Google account.",
  },

  /* -- the three the payment stage will send ----------------------------- */
  opened: {
    subject: "The course is yours.",
    preheader: "You can start now.",
    heading: "The course is yours.",
    body: "Your payment is confirmed and every lesson is open on your account. Start with the introduction.",
    action: "Start the course",
    rows: { amount: "Amount", method: "Method", order: "Order", date: "Date" },
    smallprint: "",
    footer: "This is your receipt, so keep it. Refunds are open for 7 days under the refund policy.",
  },
  notFound: {
    subject: "We cannot find the transfer.",
    preheader: "Send us a picture of it and we will look again.",
    heading: "We cannot find the transfer.",
    body: "We checked InstaPay and found no transfer for this amount. If you did send it, message us a picture on WhatsApp and we will look again.",
    action: "Send the picture",
    rows: { amount: "Amount", order: "Order", reason: "Reason" },
    defaultReason: "The transfer did not arrive",
    smallprint: "",
    footer:
      "If you have not sent it yet, you can pay by card on the course page and the course opens once it is confirmed.",
  },
  waiting: {
    subject: "A transfer is waiting.",
    preheader: (amount: string, student: string) => `${amount} from ${student}`,
    heading: "A transfer is waiting.",
    body: "Check InstaPay, and if the money arrived, open the course for the student.",
    action: "Review the transfer",
    rows: { amount: "Amount", student: "Student", order: "Order" },
    smallprint: "",
    footer: "Only the course owner gets this email.",
  },

  /* -- the owner's security notices -------------------------------------- */
  notice: {
    rows: { when: "When", device: "Device", remaining: "Remaining" },
    nothingToDo: "If this was you, there is nothing to do.",
    goToDashboard: "Go to the dashboard",
    changePassword: "Change your password",
    /** On an Arabic message this is the one line that must stay a command. */
    retakeAccount:
      "If it was not you, whoever did it had your password and a code. Run <code>npm run admin:setup -- --reset</code> on the server to take the account back.",
    retakeAccountText:
      "If it was not you, whoever did it had your password and a code. Run `npm run admin:setup -- --reset` on the server to take the account back.",
  },
  newDevice: {
    subject: "New sign-in to your dashboard",
    preheader: (device: string) => `${device} signed in to the dashboard.`,
    heading: "New sign-in to your dashboard",
    body: (brand: string) =>
      `Someone signed in to the ${brand} dashboard from a device we had not seen before.`,
    footer:
      "If it was not you, change your dashboard password now and take a new set of recovery codes. Whoever signed in had both your password and a code.",
  },
  passwordChanged: {
    subject: "Your dashboard password was changed",
    preheader: "The password for your dashboard was changed.",
    heading: "Your dashboard password was changed",
    body: (brand: string) => `The password for your ${brand} dashboard was changed.`,
    smallprint: "Every other dashboard session has been signed out.",
    footer:
      "If it was not you, whoever changed it had your old password and a code from your authenticator app. Use a recovery code to sign in and change it back.",
  },
  totpRotated: {
    subject: "Your dashboard authenticator app was changed",
    preheader: "The authenticator app for your dashboard was changed.",
    heading: "Your dashboard authenticator app was changed",
    body: (brand: string) =>
      `The authenticator app for your ${brand} dashboard was moved to a new one.`,
    smallprint:
      "Your old app no longer works, and every other dashboard session has been signed out. Your recovery codes are unchanged.",
  },
  recoveryCodes: {
    subject: "Your dashboard recovery codes were replaced",
    preheader: "A new set of dashboard recovery codes was issued.",
    heading: "Your dashboard recovery codes were replaced",
    body: (brand: string) =>
      `A new set of recovery codes was issued for your ${brand} dashboard.`,
    smallprint:
      "Any list you wrote down before this has stopped working. The codes themselves are never sent by email.",
  },
  recoveryCodeUsed: {
    subject: "A recovery code was used to sign in",
    preheader: "A recovery code was used to open your dashboard.",
    heading: "A recovery code was used to sign in",
    body: (brand: string) =>
      `Someone signed in to your ${brand} dashboard with a recovery code instead of the authenticator app.`,
    left: (count: number) => `${String(count)} ${count === 1 ? "code" : "codes"} left`,
    smallprint: "That code has been used up and will not work again.",
    footer:
      "If it was not you, change your dashboard password now and take a new set of recovery codes. Whoever signed in had both your password and a code from your list.",
  },
  codeGuessing: {
    subject: "Someone is guessing codes on your dashboard",
    preheader: "Someone got your password right and is now guessing codes.",
    heading: "Someone is guessing codes on your dashboard",
    body: (brand: string) =>
      `Someone signed in to your ${brand} dashboard with the right password and then got the authenticator code wrong five times.`,
    smallprint:
      "They did not get in — the attempt was stopped. But reaching that step means they had your password. If this was you mistyping, there is nothing to do.",
    footer:
      "If it was not you, change your dashboard password now. We will not send this warning again for another hour, however many attempts there are.",
  },
  codeLock: {
    subject: "Too many wrong codes on your dashboard",
    preheader: "Five wrong codes in a row. That session has been signed out.",
    heading: "Too many wrong codes on your dashboard",
    body: (brand: string) =>
      `Someone signed in to the ${brand} dashboard got five codes wrong in a row while trying to change your account's security settings.`,
    smallprint:
      "That session has been signed out, and those settings are locked for 15 minutes. If this was you fumbling your phone, sign in again in 15 minutes.",
    footer:
      "If it was not you, somebody had a signed-in dashboard session. Change your password, take a new set of recovery codes, and sign every other session out.",
  },
};

export type MailWords = typeof en;

const ar = {
  brand: "محمد فايد",

  confirm: {
    subject: "أكد إيميلك",
    preheader: "ضغطة واحدة وتكمّل.",
    heading: "أكد إيميلك",
    body: "دوس على الزرار عشان نتأكد إن الإيميل ده بتاعك، وبعدها تكمّل للكورس على طول.",
    action: "أكد الإيميل",
    smallprint: "اللينك شغال لمدة 24 ساعة.",
    footer: "وصلك الإيميل ده عشان حد عمل حساب بيه. لو مش إنت، تجاهله.",
  },
  reset: {
    subject: "غيّر كلمة السر",
    preheader: "اختار كلمة سر جديدة لحسابك.",
    heading: "غيّر كلمة السر",
    body: "وصلنا طلب لتغيير كلمة سر حسابك. دوس على الزرار واختار واحدة جديدة.",
    action: "اختار كلمة سر جديدة",
    smallprint: "اللينك شغال 30 دقيقة ولمرة واحدة. بعد التغيير هتخرج من كل أجهزتك.",
    footer: "لو مش إنت اللي طلبت، تجاهل الإيميل. كلمة السر هتفضل زي ما هي.",
  },

  googleLinked: {
    subject: "دلوقتي تقدر تدخل بـ Google",
    preheader: "الباسورد اللي كان على الحساب اتشال.",
    heading: "دلوقتي تقدر تدخل بـ Google",
    body: "لسه داخل بـ Google لأول مرة، فدي بقت طريقة دخولك من دلوقتي. الباسورد اللي كان على الحساب ده اتشال، وأي جهاز تاني كان داخل بيه اتقفل.",
    action: "ادخل الموقع",
    smallprint: "عايز باسورد كمان؟ من صفحة الدخول دوس «نسيت الباسورد؟» وحط واحدة جديدة.",
    footer:
      "لو مش إنت اللي عملت ده، يبقى في حد تاني واصل لحساب Google بتاعك. حط باسورد جديدة حالًا من «نسيت الباسورد؟»، وأمّن حساب Google.",
  },

  opened: {
    subject: "الكورس بقى معاك.",
    preheader: "تقدر تبدأ دلوقتي.",
    heading: "الكورس بقى معاك.",
    body: "الدفع اتأكد، وكل الدروس مفتوحة على حسابك. ابدأ من المقدمة.",
    action: "ابدأ الكورس",
    rows: { amount: "المبلغ", method: "طريقة الدفع", order: "رقم الطلب", date: "التاريخ" },
    smallprint: "",
    footer: "ده إيصالك، احتفظ بيه. الاسترجاع متاح خلال 7 أيام حسب سياسة الاسترجاع.",
  },
  notFound: {
    subject: "مش لاقيين التحويل.",
    preheader: "ابعتلنا صورة التحويل ونراجع تاني.",
    heading: "مش لاقيين التحويل.",
    body: "راجعنا إنستاباي ومش لاقيين تحويل بالمبلغ ده. لو حولت فعلًا، ابعتلنا صورة التحويل على واتساب وهنراجع تاني.",
    action: "ابعت صورة التحويل",
    rows: { amount: "المبلغ", order: "رقم الطلب", reason: "السبب" },
    defaultReason: "التحويل ماوصلش",
    smallprint: "",
    footer:
      "لو لسه ماحولتش، تقدر تدفع بالكارت من صفحة الكورس والكورس يتفتح أول ما الدفع يتأكد.",
  },
  waiting: {
    subject: "في تحويل مستنيك.",
    preheader: (amount: string, student: string) => `${amount} من ${student}`,
    heading: "في تحويل مستنيك.",
    body: "راجع إنستاباي، ولو الفلوس وصلت افتح الكورس للطالب.",
    action: "راجع التحويل",
    rows: { amount: "المبلغ", student: "الطالب", order: "رقم الطلب" },
    smallprint: "",
    footer: "الإيميل ده بيوصل لصاحب الكورس بس.",
  },

  notice: {
    rows: { when: "الوقت", device: "الجهاز", remaining: "الباقي" },
    nothingToDo: "لو ده إنت، مفيش حاجة تعملها.",
    goToDashboard: "افتح لوحة التحكم",
    changePassword: "غيّر كلمة السر",
    retakeAccount:
      "لو مش إنت، يبقى اللي عمل كده معاه كلمة السر وكود. شغّل <code>npm run admin:setup -- --reset</code> على السيرفر عشان تسترجع الحساب.",
    retakeAccountText:
      "لو مش إنت، يبقى اللي عمل كده معاه كلمة السر وكود. شغّل `npm run admin:setup -- --reset` على السيرفر عشان تسترجع الحساب.",
  },
  newDevice: {
    subject: "دخول جديد على لوحة التحكم",
    preheader: (device: string) => `${device} دخل على لوحة التحكم.`,
    heading: "دخول جديد على لوحة التحكم",
    body: (brand: string) => `في حد دخل على لوحة تحكم ${brand} من جهاز ما شفناهوش قبل كده.`,
    footer:
      "لو مش إنت، غيّر كلمة سر لوحة التحكم دلوقتي وخد مجموعة أكواد استرجاع جديدة. اللي دخل كان معاه كلمة السر وكود كمان.",
  },
  passwordChanged: {
    subject: "كلمة سر لوحة التحكم اتغيرت",
    preheader: "كلمة سر لوحة التحكم بتاعتك اتغيرت.",
    heading: "كلمة سر لوحة التحكم اتغيرت",
    body: (brand: string) => `كلمة سر لوحة تحكم ${brand} بتاعتك اتغيرت.`,
    smallprint: "كل الجلسات التانية على لوحة التحكم اتقفلت.",
    footer:
      "لو مش إنت، يبقى اللي غيّرها كان معاه كلمة السر القديمة وكود من تطبيق المصادقة. استخدم كود استرجاع عشان تدخل وترجعها.",
  },
  totpRotated: {
    subject: "تطبيق المصادقة بتاع لوحة التحكم اتغير",
    preheader: "تطبيق المصادقة بتاع لوحة التحكم اتغير.",
    heading: "تطبيق المصادقة بتاع لوحة التحكم اتغير",
    body: (brand: string) => `تطبيق المصادقة بتاع لوحة تحكم ${brand} اتنقل لواحد جديد.`,
    smallprint:
      "التطبيق القديم بقى مش شغال، وكل الجلسات التانية على لوحة التحكم اتقفلت. أكواد الاسترجاع زي ما هي.",
  },
  recoveryCodes: {
    subject: "أكواد استرجاع لوحة التحكم اتبدلت",
    preheader: "اتعملت مجموعة أكواد استرجاع جديدة للوحة التحكم.",
    heading: "أكواد استرجاع لوحة التحكم اتبدلت",
    body: (brand: string) => `اتعملت مجموعة أكواد استرجاع جديدة للوحة تحكم ${brand}.`,
    smallprint:
      "أي قائمة كتبتها قبل كده بقت مش شغالة. والأكواد نفسها عمرها ما بتتبعت في إيميل.",
  },
  recoveryCodeUsed: {
    subject: "اتستخدم كود استرجاع للدخول",
    preheader: "اتستخدم كود استرجاع عشان يفتح لوحة التحكم.",
    heading: "اتستخدم كود استرجاع للدخول",
    body: (brand: string) =>
      `في حد دخل على لوحة تحكم ${brand} بكود استرجاع بدل تطبيق المصادقة.`,
    /*
     * "فاضل 7 أكواد" rather than a number with a plural stuck on it.
     * Arabic does not count the way English does — "أكواد باقيين" is the
     * plural for people — and a security warning is the wrong place for a
     * sentence that reads as if a machine assembled it.
     */
    left: (count: number) => (count === 1 ? "فاضل كود واحد" : `فاضل ${String(count)} أكواد`),
    smallprint: "الكود ده اتستهلك ومش هيشتغل تاني.",
    footer:
      "لو مش إنت، غيّر كلمة سر لوحة التحكم دلوقتي وخد مجموعة أكواد استرجاع جديدة. اللي دخل كان معاه كلمة السر وكود من قائمتك.",
  },
  codeGuessing: {
    subject: "في حد بيخمّن أكواد على لوحة التحكم",
    preheader: "في حد عرف كلمة السر وبيخمّن الأكواد دلوقتي.",
    heading: "في حد بيخمّن أكواد على لوحة التحكم",
    body: (brand: string) =>
      `في حد دخل على لوحة تحكم ${brand} بكلمة السر الصح وبعدين غلط في كود المصادقة خمس مرات.`,
    smallprint:
      "ما دخلش — المحاولة اتوقفت. بس وصوله للخطوة دي معناه إن كلمة السر كانت معاه. ولو ده إنت وكنت بتكتب غلط، مفيش حاجة تعملها.",
    footer:
      "لو مش إنت، غيّر كلمة سر لوحة التحكم دلوقتي. ومش هنبعت التحذير ده تاني قبل ساعة، مهما كان عدد المحاولات.",
  },
  codeLock: {
    subject: "أكواد غلط كتير على لوحة التحكم",
    preheader: "خمس أكواد غلط ورا بعض. الجلسة دي اتقفلت.",
    heading: "أكواد غلط كتير على لوحة التحكم",
    body: (brand: string) =>
      `في حد داخل على لوحة تحكم ${brand} غلط في الكود خمس مرات ورا بعض وهو بيحاول يغير إعدادات أمان حسابك.`,
    smallprint:
      "الجلسة دي اتقفلت، والإعدادات دي مقفولة لمدة 15 دقيقة. ولو ده إنت والموبايل تعبك، ادخل تاني بعد 15 دقيقة.",
    footer:
      "لو مش إنت، يبقى في حد كانت معاه جلسة مفتوحة على لوحة التحكم. غيّر كلمة السر، وخد أكواد استرجاع جديدة، واقفل كل الجلسات التانية.",
  },
} satisfies MailWords;

const WORDS: Record<MailLang, MailWords> = { ar, en };

export function wordsFor(lang: MailLang): MailWords {
  return WORDS[lang];
}
