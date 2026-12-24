/**
 * Making an account.
 */
import { Prisma, Role, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { hashPassword } from "../../../../lib/auth/password.js";
import type { MailLang } from "../../../../lib/mail/mail-language.js";
import { AppError } from "../../../../utils/app-error.js";
import { startSession } from "./sessions.js";
import type { AuthContext, AuthResult } from "./sessions.js";
import type { RegisterInput } from "../../schemas/auth.schema.js";
import { sendVerificationEmail } from "../email.service.js";

/** True unless the owner has closed sign-ups. A missing row means the defaults. */
async function registrationIsOpen(): Promise<boolean> {
  const settings = await prisma.siteSettings.findUnique({ where: { id: "site" } });
  return settings?.isRegistrationOpen ?? true;
}

/**
 * `lang` is the language the visitor was reading when they filled the form,
 * taken off a header by the controller. It is here rather than on
 * `AuthContext` on purpose: the context is the device and the origin, facts
 * the server established about the request and uses for sessions, audit and
 * device limits. This is a preference the browser stated, it reaches exactly
 * one line of this function, and putting it in the context would hand it to
 * every service that takes one and invite somebody to trust it.
 */
export async function register(
  input: RegisterInput,
  context: AuthContext,
  lang: MailLang,
): Promise<AuthResult> {
  if (!(await registrationIsOpen())) {
    throw new AppError(403, "REGISTRATION_CLOSED", "Sign-ups are closed at the moment.");
  }

  const passwordHash = await hashPassword(input.password);

  let user: User;
  try {
    user = await prisma.user.create({
      data: {
        // No name: see the register schema. Google fills one in; this does not.
        email: input.email,
        passwordHash,
        // Not from the request, now or ever. The only OWNER is the one the
        // seed makes.
        role: Role.STUDENT,
        status: UserStatus.ACTIVE,
      },
    });
  } catch (error) {
    // Two requests can pass the same uniqueness check at the same time, so the
    // constraint is the real guard and this is the race landing.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists.");
    }
    throw error;
  }

  const result = await startSession(user, context.device, context);

  await writeAuditLog({
    action: "auth.register",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    meta: { email: user.email, deviceLabel: context.device.label },
    origin: context.origin,
  });

  // After the answer is settled and never waited for: the account exists and
  // the session is live whatever the mail server does next. Only this path
  // sends one — an account created through Google arrives with the address
  // already proven, so there is nothing to confirm.
  sendVerificationEmail(user, lang);

  return result;
}
