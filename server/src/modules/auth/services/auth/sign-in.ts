/**
 * Signing in with an email address and a password.
 */
import { Role, UserStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { verifyAgainstDummyHash, verifyPassword } from "../../../../lib/auth/password.js";
import { AppError } from "../../../../utils/app-error.js";
import { startSession } from "./sessions.js";
import type { AuthContext, AuthResult } from "./sessions.js";
import type { LoginInput } from "../../schemas/auth.schema.js";

/**
 * One message for every way a sign-in can fail. Separate answers for "no such
 * email" and "wrong password" would turn this endpoint into a way to find out
 * who has an account.
 */
function invalidCredentials(): AppError {
  return new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
}

export async function login(input: LoginInput, context: AuthContext): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  const failed = async (reason: string): Promise<never> => {
    await writeAuditLog({
      action: "auth.login_failed",
      // Never the password, and never whether the email matched anything
      // beyond this row's own actorId.
      actorId: user?.id,
      targetType: "User",
      targetId: user?.id,
      meta: { email: input.email, reason },
      origin: context.origin,
    });
    throw invalidCredentials();
  };

  // No account, or one that has only ever used Google: still spend the time a
  // real verify would, so the response time says nothing.
  if (!user || !user.passwordHash) {
    await verifyAgainstDummyHash(input.password);
    return failed(user ? "no_password" : "unknown_email");
  }

  if (!(await verifyPassword(user.passwordHash, input.password))) {
    return failed("wrong_password");
  }

  // Only now that the password is proven. The owner signs in at
  // /api/admin/auth with a code from their authenticator app, and never here.
  // This answers exactly as it would for a wrong password, so the owner's
  // email cannot be found by trying it on the student form.
  if (user.role === Role.OWNER) {
    return failed("owner_must_use_admin_login");
  }

  if (user.status === UserStatus.SUSPENDED) {
    await writeAuditLog({
      action: "auth.login_failed",
      actorId: user.id,
      targetType: "User",
      targetId: user.id,
      meta: { email: user.email, reason: "suspended" },
      origin: context.origin,
    });
    throw new AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.");
  }

  const result = await startSession(user, context.device, context);

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await writeAuditLog({
    action: "auth.login",
    actorId: user.id,
    targetType: "Session",
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  return result;
}
