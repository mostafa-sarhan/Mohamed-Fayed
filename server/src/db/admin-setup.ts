/**
 * `npm run admin:setup` — the only way to become the owner.
 *
 * There is deliberately no endpoint that does this. Creating an admin account
 * is not something a request should ever be able to ask for, however well
 * guarded: the one path to it runs through a shell on the server, which is
 * exactly the access level that should be required.
 *
 * What it prints is a link that is good for thirty minutes and dies when it
 * is used. Nothing is sent by email — the person running the command is the
 * person who needs it, and it is already on their screen.
 *
 *   npm run admin:setup               start, or resume an unfinished setup
 *   npm run admin:setup -- --reset    start again on an account already set up
 *   npm run admin:setup -- --transfer move the dashboard to OWNER_EMAIL from
 *                                     whichever account holds it now
 */
import { EmailTokenPurpose, Role, SessionKind, UserStatus } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { issueEmailToken } from "../lib/auth/email-tokens.js";

const RESET_FLAG = "--reset";
const TRANSFER_FLAG = "--transfer";

/** The display name a freshly made owner account starts with. */
const DEFAULT_NAME = "Mohamed Fayed";

function line(text = ""): void {
  console.log(text);
}

/**
 * Takes the dashboard away from an account that is not OWNER_EMAIL.
 *
 * Everything that account could sign in with goes at once, in one
 * transaction: the role, its dashboard sessions, any open challenge, any
 * unused setup link, the authenticator app and the recovery codes. Leaving
 * any one of them would leave a way back in — a thirty-day refresh token is
 * as good as the role it was minted under, and a setup link is better.
 *
 * It becomes an ordinary student account rather than being deleted. Deleting
 * it would take its enrolments and payments with it, and the person is not
 * necessarily gone; they are just not the owner any more.
 */
async function transferFrom(previous: { id: string; email: string }): Promise<void> {
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: previous.id },
      data: { role: Role.STUDENT },
    });

    await tx.session.updateMany({
      where: { userId: previous.id, kind: SessionKind.ADMIN, revokedAt: null },
      data: { revokedAt: now, revokeReason: "owner_transferred" },
    });

    await tx.adminSignInChallenge.updateMany({
      where: { userId: previous.id, consumedAt: null },
      data: { consumedAt: now },
    });

    await tx.emailToken.updateMany({
      where: {
        userId: previous.id,
        purpose: EmailTokenPurpose.ADMIN_SETUP,
        usedAt: null,
      },
      data: { usedAt: now },
    });

    await tx.adminTwoFactor.deleteMany({ where: { userId: previous.id } });
    await tx.recoveryCode.deleteMany({ where: { userId: previous.id } });
    await tx.adminKnownDevice.deleteMany({ where: { userId: previous.id } });

    await tx.auditLog.create({
      data: {
        action: "admin.owner_transferred",
        targetType: "User",
        targetId: previous.id,
        meta: { from: previous.email, to: env.OWNER_EMAIL, by: "admin:setup --transfer" },
      },
    });
  });

  line(`Took the dashboard from ${previous.email}.`);
  line("Its role, dashboard sessions, setup links, authenticator app and");
  line("recovery codes are gone. It is an ordinary student account now.");
}

async function main(): Promise<void> {
  const reset = process.argv.includes(RESET_FLAG);
  const transfer = process.argv.includes(TRANSFER_FLAG);

  const email = env.OWNER_EMAIL;

  /*
   * One owner, and it is the account OWNER_EMAIL names.
   *
   * Pointing the setting at a new address used to be enough on its own, and
   * it left the old account signed in with every credential it had. The
   * sign-in path now checks the address as well as the role, so that account
   * can no longer get in — but it would still be holding an OWNER row, which
   * is a loaded gun if the setting is ever moved back. So this command stops
   * and says what it found.
   */
  const others = await prisma.user.findMany({
    where: { role: Role.OWNER, email: { not: email } },
    select: { id: true, email: true },
  });

  if (others.length > 0) {
    if (!transfer) {
      line();
      line(`OWNER_EMAIL is ${email}, but the dashboard belongs to:`);
      for (const other of others) line(`    ${other.email}`);
      line();
      line("Nothing has been changed. That account cannot sign in — the address");
      line("is checked as well as the role — but it still holds the role, and it");
      line("still has a password, an authenticator app and recovery codes.");
      line();
      line("To move the dashboard to this address and take all of that away:");
      line();
      line(`    npm run admin:setup -- ${TRANSFER_FLAG}`);
      line();
      line("Or put OWNER_EMAIL back to the address above and run this again.");
      process.exitCode = 1;
      return;
    }

    for (const other of others) await transferFrom(other);
    line();
  } else if (transfer) {
    line(`Nothing to transfer: no other account holds the dashboard.`);
    line();
  }

  let user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    user = await prisma.user.create({
      data: {
        email,
        name: DEFAULT_NAME,
        role: Role.OWNER,
        status: UserStatus.ACTIVE,
        // Nothing to confirm: the address is configuration, not something
        // anybody typed into a form.
        emailVerifiedAt: new Date(),
      },
    });
    line(`Created the owner account for ${email}.`);
  } else if (user.role !== Role.OWNER || user.status !== UserStatus.ACTIVE) {
    // The seed does this too. Repeated here because this command is the one
    // people reach for when something is wrong with the owner account.
    user = await prisma.user.update({
      where: { id: user.id },
      data: { role: Role.OWNER, status: UserStatus.ACTIVE },
    });
    line(`Repaired the owner account for ${email} (role and status).`);
  }

  const twoFactor = await prisma.adminTwoFactor.findUnique({ where: { userId: user.id } });
  const alreadySetUp =
    user.passwordHash !== null && twoFactor?.secretEncrypted != null && twoFactor.enabledAt !== null;

  if (alreadySetUp && !reset) {
    line();
    line(`${email} is already set up with a password and an authenticator app.`);
    line("Sign in at /admin/login.");
    line();
    line(`To start again — this clears the password, the authenticator app and the`);
    line(`recovery codes, and signs every dashboard session out:`);
    line();
    line(`    npm run admin:setup -- ${RESET_FLAG}`);
    line();
    // Not an error: asking and being told "no need" is a perfectly good
    // outcome, and a non-zero exit would make it look like a failure in CI.
    return;
  }

  if (reset) {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: null, passwordChangedAt: null },
      });

      await tx.adminTwoFactor.deleteMany({ where: { userId: user.id } });
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.adminSignInChallenge.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });

      await tx.session.updateMany({
        where: { userId: user.id, kind: SessionKind.ADMIN, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: "admin_setup_reset" },
      });
    });

    line();
    line("Cleared the password, the authenticator app and the recovery codes.");
    line("Every dashboard session has been signed out.");
  }

  // Issuing invalidates any earlier unused setup token, so the last link
  // printed is always the only one that works.
  const token = await issueEmailToken(user.id, EmailTokenPurpose.ADMIN_SETUP);

  line();
  line("Open this link within 30 minutes. It can only be used once:");
  line();
  line(`    ${env.CLIENT_ORIGIN}/admin/setup?token=${token}`);
  line();
  line("You will set a password, scan a QR code with an authenticator app, and");
  line("be shown ten recovery codes. Write those down: they are shown once.");
  line();
}

try {
  await main();
} catch (error) {
  console.error("admin:setup failed:", error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
