/**
 * Fake students, for working on the dashboard without real people in it.
 *
 *   npm run db:demo            adds them
 *   npm run db:demo -- --clear removes them, and nothing else
 *
 * Three rules make this safe to have in the repository:
 *
 * 1. **It refuses to run in production.** Not a warning, not a prompt — it
 *    exits. The whole point of demo data is that it is obviously not real,
 *    and the whole danger of it is that one day it is sitting in the real
 *    database next to real students.
 * 2. **Every address ends in `@demo.invalid`.** `.invalid` is reserved by
 *    RFC 2606 precisely so it can never be registered, so nothing here can
 *    ever receive mail even if something tried to send it. `--clear` uses
 *    that suffix as its only definition of what it owns, which is why it
 *    cannot delete a real account by mistake.
 * 3. **It never touches an account it did not make.** No updates by name, no
 *    "fix up any student missing an enrolment".
 *
 * It sends no email: these rows are written straight to the database, and
 * none of the code that sends mail is reached.
 */
import {
  EnrollmentSource,
  PaymentProvider,
  PaymentStatus,
  Role,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../config/prisma.js";

/** The suffix that says a row belongs to this script. */
const DEMO_DOMAIN = "@demo.invalid";

/** Thirty days, the window the dashboard's device figures look back over. */
const DAY = 24 * 60 * 60 * 1000;

type Plan = {
  name: string;
  /** The local part of the address; the domain is always the demo one. */
  handle: string;
  access: "enrolled" | "unpaid" | "suspended";
  /** How they got access, for the enrolled ones. */
  paid?: { amountCents: number; method: "INSTAPAY" | "CARD" } | "free";
  /** Distinct devices seen in the window. Four or more is flagged. */
  devices?: number;
  /** Refused sign-ins in the window. */
  refused?: number;
  /** Live sessions right now. */
  signedIn?: number;
  emailConfirmed?: boolean;
  joinedDaysAgo: number;
  lastActiveDaysAgo?: number;
  suspendReason?: string;
};

/**
 * Forty students covering every state the page can be in.
 *
 * Arabic names are not decoration: the list, the search, the CSV and the
 * avatar initials all behave differently with them, and a sample made only
 * of Latin names tests none of that. The long names are here for the same
 * reason — a table that looks right until somebody has a real name is a
 * table that is not finished.
 */
const PLAN: Plan[] = [
  // -- enrolled, ordinary ---------------------------------------------------
  { name: "Sara Ali", handle: "sara.ali", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 2, signedIn: 2, joinedDaysAgo: 20, lastActiveDaysAgo: 0 },
  { name: "مريم سعيد", handle: "mariam.said", access: "enrolled", paid: { amountCents: 250_000, method: "INSTAPAY" }, devices: 1, signedIn: 1, joinedDaysAgo: 3, lastActiveDaysAgo: 0 },
  { name: "Omar Fathy", handle: "omar.fathy", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 1, signedIn: 1, joinedDaysAgo: 2, lastActiveDaysAgo: 0 },
  { name: "سلمى وائل", handle: "salma.wael", access: "enrolled", paid: { amountCents: 250_000, method: "INSTAPAY" }, devices: 1, signedIn: 1, joinedDaysAgo: 5, lastActiveDaysAgo: 0 },
  { name: "Mohab Ezz", handle: "mohab.ezz", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 2, signedIn: 2, joinedDaysAgo: 13, lastActiveDaysAgo: 0 },
  { name: "Dina Ashraf", handle: "dina.ashraf", access: "enrolled", paid: { amountCents: 180_000, method: "INSTAPAY" }, devices: 2, signedIn: 1, joinedDaysAgo: 26, lastActiveDaysAgo: 1 },
  { name: "أحمد عبد الرحمن", handle: "ahmed.abdelrahman", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 1, signedIn: 1, joinedDaysAgo: 9, lastActiveDaysAgo: 2 },
  { name: "Yara Kamal", handle: "yara.kamal", access: "enrolled", paid: "free", devices: 1, signedIn: 1, joinedDaysAgo: 7, lastActiveDaysAgo: 0 },
  { name: "Mostafa Lotfy", handle: "mostafa.lotfy", access: "enrolled", paid: { amountCents: 250_000, method: "INSTAPAY" }, devices: 2, signedIn: 2, joinedDaysAgo: 30, lastActiveDaysAgo: 3 },
  { name: "نورهان إبراهيم", handle: "nourhan.ibrahim", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 1, signedIn: 0, joinedDaysAgo: 40, lastActiveDaysAgo: 12 },

  // -- enrolled and flagged -------------------------------------------------
  { name: "Karim Adel", handle: "karim.adel", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 5, refused: 7, signedIn: 2, joinedDaysAgo: 22, lastActiveDaysAgo: 0 },
  { name: "Nour Hassan", handle: "nour.hassan", access: "enrolled", paid: { amountCents: 250_000, method: "INSTAPAY" }, devices: 4, refused: 3, signedIn: 2, joinedDaysAgo: 25, lastActiveDaysAgo: 1 },
  { name: "عبد الرحمن محمد السيد", handle: "abdelrahman.elsayed", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 6, refused: 11, signedIn: 2, joinedDaysAgo: 18, lastActiveDaysAgo: 0 },
  { name: "Mahmoud Ibrahim Abdel Aziz El Shennawy", handle: "mahmoud.elshennawy", access: "enrolled", paid: { amountCents: 250_000, method: "INSTAPAY" }, devices: 4, refused: 2, signedIn: 1, joinedDaysAgo: 33, lastActiveDaysAgo: 4 },

  // -- unpaid ---------------------------------------------------------------
  { name: "Youssef Nabil", handle: "y.nabil", access: "unpaid", devices: 1, signedIn: 1, joinedDaysAgo: 2, lastActiveDaysAgo: 0 },
  { name: "Hana Mahmoud", handle: "hana.m", access: "unpaid", devices: 0, signedIn: 0, joinedDaysAgo: 4, lastActiveDaysAgo: 2 },
  { name: "Laila Hany", handle: "laila.hany", access: "unpaid", devices: 1, signedIn: 1, joinedDaysAgo: 3, lastActiveDaysAgo: 1 },
  { name: "Ahmed Mostafa", handle: "ahmed.mostafa", access: "unpaid", devices: 1, signedIn: 1, joinedDaysAgo: 2, lastActiveDaysAgo: 0 },
  { name: "فاطمة الزهراء حسين", handle: "fatma.hussein", access: "unpaid", devices: 1, signedIn: 0, joinedDaysAgo: 6, lastActiveDaysAgo: 5 },
  { name: "Peter Wagdy", handle: "peter.wagdy", access: "unpaid", emailConfirmed: false, devices: 0, signedIn: 0, joinedDaysAgo: 1 },
  { name: "Maya Sherif", handle: "maya.sherif", access: "unpaid", emailConfirmed: false, devices: 0, signedIn: 0, joinedDaysAgo: 0 },
  { name: "خالد عمرو", handle: "khaled.amr", access: "unpaid", devices: 2, signedIn: 1, joinedDaysAgo: 11, lastActiveDaysAgo: 3 },
  { name: "Rana Tamer", handle: "rana.tamer", access: "unpaid", devices: 1, signedIn: 0, joinedDaysAgo: 15, lastActiveDaysAgo: 9 },
  { name: "Zeyad Hesham", handle: "zeyad.hesham", access: "unpaid", devices: 0, signedIn: 0, joinedDaysAgo: 45, lastActiveDaysAgo: 40 },

  // -- unpaid and flagged ---------------------------------------------------
  { name: "Bassem Roufail", handle: "bassem.roufail", access: "unpaid", devices: 5, refused: 9, signedIn: 0, joinedDaysAgo: 16, lastActiveDaysAgo: 1 },

  // -- suspended ------------------------------------------------------------
  { name: "Tarek Samir", handle: "tarek.samir", access: "suspended", paid: { amountCents: 250_000, method: "CARD" }, devices: 7, refused: 14, signedIn: 0, joinedDaysAgo: 38, lastActiveDaysAgo: 9, suspendReason: "Account shared with at least four other people." },
  { name: "Hossam Gad", handle: "hossam.gad", access: "suspended", devices: 1, signedIn: 0, joinedDaysAgo: 50, lastActiveDaysAgo: 30, suspendReason: "Chargeback on the card payment." },
  { name: "منى عبد الله", handle: "mona.abdullah", access: "suspended", paid: { amountCents: 250_000, method: "INSTAPAY" }, devices: 2, signedIn: 0, joinedDaysAgo: 60, lastActiveDaysAgo: 21, suspendReason: "Asked us to close the account." },

  // -- the long tail, so the list pages ------------------------------------
  { name: "Ali Gaber", handle: "ali.gaber", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 1, signedIn: 1, joinedDaysAgo: 41, lastActiveDaysAgo: 6 },
  { name: "Sandra Nabil", handle: "sandra.nabil", access: "enrolled", paid: "free", devices: 1, signedIn: 1, joinedDaysAgo: 44, lastActiveDaysAgo: 8 },
  { name: "Mina Samy", handle: "mina.samy", access: "unpaid", devices: 1, signedIn: 0, joinedDaysAgo: 47, lastActiveDaysAgo: 20 },
  { name: "هدى مصطفى", handle: "hoda.mostafa", access: "enrolled", paid: { amountCents: 200_000, method: "INSTAPAY" }, devices: 2, signedIn: 1, joinedDaysAgo: 52, lastActiveDaysAgo: 11 },
  { name: "Amr Diab Shaaban", handle: "amr.shaaban", access: "unpaid", devices: 0, signedIn: 0, joinedDaysAgo: 55 },
  { name: "Nada Elsherif", handle: "nada.elsherif", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 1, signedIn: 1, joinedDaysAgo: 58, lastActiveDaysAgo: 14 },
  { name: "Seif Eldin Mahmoud", handle: "seif.mahmoud", access: "enrolled", paid: { amountCents: 250_000, method: "INSTAPAY" }, devices: 4, refused: 1, signedIn: 2, joinedDaysAgo: 62, lastActiveDaysAgo: 2 },
  { name: "ياسمين أحمد", handle: "yasmin.ahmed", access: "unpaid", devices: 1, signedIn: 1, joinedDaysAgo: 65, lastActiveDaysAgo: 4 },
  { name: "George Fawzy", handle: "george.fawzy", access: "enrolled", paid: "free", devices: 1, signedIn: 0, joinedDaysAgo: 70, lastActiveDaysAgo: 25 },
  { name: "Habiba Yasser", handle: "habiba.yasser", access: "unpaid", devices: 0, signedIn: 0, joinedDaysAgo: 73 },
  { name: "محمد عبد الفتاح الششتاوي العزب", handle: "mohamed.elazab", access: "enrolled", paid: { amountCents: 250_000, method: "CARD" }, devices: 2, signedIn: 1, joinedDaysAgo: 78, lastActiveDaysAgo: 16 },
  { name: "Kirollos Emad", handle: "kirollos.emad", access: "unpaid", devices: 1, signedIn: 0, joinedDaysAgo: 80, lastActiveDaysAgo: 30 },
];

const ago = (days: number): Date => new Date(Date.now() - days * DAY);

const DEVICE_LABELS = [
  "Chrome on Windows",
  "Safari on iPhone",
  "Chrome on Android",
  "Safari on Mac",
  "Edge on Windows",
  "Firefox on Windows",
  "Samsung Internet on Android",
];

function refuse(): void {
  console.error("db:demo refuses to run with NODE_ENV=production.");
  process.exitCode = 1;
}

async function clear(): Promise<void> {
  // Deleting the users would be enough — Session and DeviceAttempt cascade —
  // but Payment and Enrollment are `onDelete: Restrict`, which is correct:
  // money should not vanish because an account was removed. So they go first,
  // explicitly, and only for accounts this script owns.
  const demo = await prisma.user.findMany({
    where: { email: { endsWith: DEMO_DOMAIN } },
    select: { id: true },
  });
  const ids = demo.map((row) => row.id);

  if (ids.length === 0) {
    console.log("No demo students to remove.");
    return;
  }

  await prisma.$transaction([
    prisma.enrollment.deleteMany({ where: { userId: { in: ids } } }),
    prisma.payment.deleteMany({ where: { userId: { in: ids } } }),
    prisma.auditLog.deleteMany({ where: { targetId: { in: ids } } }),
    prisma.user.deleteMany({ where: { id: { in: ids } } }),
  ]);

  console.log(`Removed ${ids.length} demo students.`);
}

async function add(): Promise<void> {
  const course = await prisma.course.findFirst({ orderBy: { createdAt: "asc" } });
  if (!course) {
    console.error("No course yet. Run `npm run db:seed` first.");
    process.exitCode = 1;
    return;
  }

  let added = 0;
  let kept = 0;

  for (const plan of PLAN) {
    const email = `${plan.handle}${DEMO_DOMAIN}`;

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      kept += 1;
      continue;
    }

    const joined = ago(plan.joinedDaysAgo);
    const suspended = plan.access === "suspended";

    const user = await prisma.user.create({
      data: {
        email,
        name: plan.name,
        role: Role.STUDENT,
        status: suspended ? UserStatus.SUSPENDED : UserStatus.ACTIVE,
        // No password hash: these accounts are never signed in to. Leaving it
        // null is also what makes them useless to anyone who finds them.
        emailVerifiedAt: plan.emailConfirmed === false ? null : joined,
        createdAt: joined,
        ...(suspended
          ? { suspendedAt: ago(Math.max(0, plan.joinedDaysAgo - 2)), suspendReason: plan.suspendReason ?? null }
          : {}),
        ...(plan.lastActiveDaysAgo === undefined ? {} : { lastLoginAt: ago(plan.lastActiveDaysAgo) }),
      },
      select: { id: true },
    });

    if (plan.paid) {
      let paymentId: string | null = null;

      if (plan.paid !== "free") {
        const payment = await prisma.payment.create({
          data: {
            userId: user.id,
            courseId: course.id,
            provider:
              plan.paid.method === "INSTAPAY" ? PaymentProvider.INSTAPAY : PaymentProvider.XPAY,
            providerRef:
              plan.paid.method === "INSTAPAY"
                ? `instapay:DEMO${plan.handle.toUpperCase().replaceAll(/[^A-Z0-9]/g, "")}`
                : `demo-card-${user.id}`,
            amountCents: plan.paid.amountCents,
            currency: course.currency,
            status: PaymentStatus.PAID,
            paidAt: joined,
            createdAt: joined,
          },
          select: { id: true },
        });
        paymentId = payment.id;
      }

      await prisma.enrollment.create({
        data: {
          userId: user.id,
          courseId: course.id,
          source:
            plan.paid === "free"
              ? EnrollmentSource.MANUAL
              : plan.paid.method === "INSTAPAY"
                ? EnrollmentSource.INSTAPAY
                : EnrollmentSource.CARD,
          ...(plan.paid === "free" ? { note: "Friend of the family." } : {}),
          ...(paymentId === null ? {} : { paymentId }),
          grantedAt: joined,
          createdAt: joined,
        },
      });
    }

    // Devices: the live ones are sessions, the rest are refused attempts, so
    // the flag and the activity list both have something true to read.
    const signedIn = Math.min(plan.signedIn ?? 0, 2);
    for (let n = 0; n < signedIn; n += 1) {
      await prisma.session.create({
        data: {
          userId: user.id,
          deviceId: `demo-${plan.handle}-${n}`,
          deviceLabel: DEVICE_LABELS[n % DEVICE_LABELS.length]!,
          refreshTokenHash: `demo-${user.id}-${n}`,
          lastSeenAt: ago(plan.lastActiveDaysAgo ?? 0),
          expiresAt: new Date(Date.now() + 30 * DAY),
          createdAt: ago(Math.min(plan.joinedDaysAgo, 29)),
        },
      });
    }

    const extraDevices = Math.max(0, (plan.devices ?? 0) - signedIn);
    const attempts: { deviceId: string; label: string; outcome: "REFUSED" | "RESOLVED"; at: Date }[] = [];

    for (let n = 0; n < extraDevices; n += 1) {
      attempts.push({
        deviceId: `demo-${plan.handle}-x${n}`,
        label: DEVICE_LABELS[(n + signedIn) % DEVICE_LABELS.length]!,
        outcome: "REFUSED",
        at: ago(Math.min(plan.joinedDaysAgo, 28) - n * 2 > 0 ? Math.min(plan.joinedDaysAgo, 28) - n * 2 : n),
      });
    }

    // Any refusals past one per extra device repeat on devices already seen,
    // which is what being passed around actually looks like.
    const extraRefusals = Math.max(0, (plan.refused ?? 0) - extraDevices);
    for (let n = 0; n < extraRefusals; n += 1) {
      const borrowed = attempts[n % Math.max(1, attempts.length)];
      attempts.push({
        deviceId: borrowed?.deviceId ?? `demo-${plan.handle}-r${n}`,
        label: borrowed?.label ?? DEVICE_LABELS[n % DEVICE_LABELS.length]!,
        outcome: "REFUSED",
        at: ago(n % 27),
      });
    }

    if (attempts.length > 0) {
      await prisma.deviceAttempt.createMany({
        data: attempts.map((attempt) => ({
          userId: user.id,
          deviceId: attempt.deviceId,
          deviceLabel: attempt.label,
          outcome: attempt.outcome,
          createdAt: attempt.at,
        })),
      });
    }

    added += 1;
  }

  console.log(`Demo students: ${added} added, ${kept} already there.`);
  console.log(`All of them end in ${DEMO_DOMAIN}. Remove with: npm run db:demo -- --clear`);
}

async function main(): Promise<void> {
  if (process.env["NODE_ENV"] === "production") return refuse();

  if (process.argv.includes("--clear")) {
    await clear();
  } else {
    await add();
  }

  await prisma.$disconnect();
}

void main();
