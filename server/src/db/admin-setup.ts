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
 *   npm run admin:setup            start, or resume an unfinished setup
 *   npm run admin:setup -- --reset start again on an account already set up
 */
import { EmailTokenPurpose, Role, SessionKind, UserStatus } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { issueEmailToken } from "../lib/email-tokens.js";

const RESET_FLAG = "--reset";

/** The display name a freshly made owner account starts with. */
const DEFAULT_NAME = "Mohamed Fayed";

function line(text = ""): void {
  console.log(text);
}

async function main(): Promise<void> {
  const reset = process.argv.includes(RESET_FLAG);

  const email = env.OWNER_EMAIL;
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
