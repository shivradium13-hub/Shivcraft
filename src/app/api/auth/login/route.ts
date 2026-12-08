import { eq, sql } from "drizzle-orm";

import { loginSchema } from "@/lib/validation";
import { maskPhone, normalisePhone10 } from "@/lib/whatsapp";
import { ApiError, ok, readJson, route } from "@/server/api/http";
import { issueOtp, verifyOtp } from "@/server/auth/otp";
import { verifyPassword } from "@/server/auth/password";
import { createSession } from "@/server/auth/session";
import { mergeGuestCart } from "@/server/cart/merge";
import { clientIp, rateLimit } from "@/server/security/rateLimit";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { getWhatsappSettings } from "@/server/whatsapp/settings";
import { isLiveMode } from "@/server/whatsapp/service";

export const runtime = "nodejs";

/** Burned when no account matches, so a wrong email/mobile costs the same time
 *  as a wrong password and the response cannot be used to enumerate accounts. */
const DUMMY_HASH =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" +
  "Y2Fubm90bWF0Y2hhbnl0aGluZ2V2ZXJiZWNhdXNldGhpc2lzbm90YXJlYWxrZXlhdGFsbA==";

const SELECT = {
  id: users.id,
  name: users.name,
  email: users.email,
  phone: users.phone,
  role: users.role,
  isBlocked: users.isBlocked,
  passwordHash: users.passwordHash,
} as const;

export const POST = route(async (request: Request) => {
  // Throttle brute-force / credential-stuffing: per source IP, then per identity.
  await rateLimit(
    `login:ip:${clientIp(request)}`,
    40,
    300,
    "Too many sign-in attempts. Please wait a few minutes and try again.",
  );

  const input = await readJson(request, loginSchema);

  // Decide whether they gave an email or a mobile number, and look up either.
  const raw = input.identifier.trim();
  const isEmail = raw.includes("@");
  const emailKey = isEmail ? raw.toLowerCase() : null;
  const phoneKey = isEmail ? null : raw.replace(/\D/g, "").slice(-10);

  await rateLimit(
    `login:id:${emailKey ?? phoneKey ?? raw.toLowerCase()}`,
    10,
    300,
    "Too many sign-in attempts for this account. Please wait a few minutes and try again.",
  );

  // `sql\`false\`` matches nothing, so a malformed identifier still runs the
  // dummy-hash path below rather than short-circuiting (no timing tell).
  const where =
    emailKey != null
      ? sql`lower(${users.email}) = ${emailKey}`
      : phoneKey && phoneKey.length === 10
        ? eq(users.phone, phoneKey)
        : sql`false`;

  const rows = await db.select(SELECT).from(users).where(where).limit(1);
  const account = rows[0];

  const matches = await verifyPassword(input.password, account?.passwordHash ?? DUMMY_HASH);

  if (!account || !matches) {
    throw new ApiError("UNAUTHORIZED", "That email/mobile or password is not right.");
  }

  if (account.isBlocked) {
    throw new ApiError(
      "FORBIDDEN",
      "This account has been suspended. Contact support if you think that is a mistake.",
    );
  }

  // Admin 2-step sign-in: after a correct admin password, require a WhatsApp OTP
  // sent to the admin's own number. Only ADMIN accounts are affected, only when
  // the admin turned it on, and never when the ADMIN_OTP_DISABLED env kill-switch
  // is set — the emergency way back in if WhatsApp delivery ever breaks. The
  // password is re-checked above on BOTH steps, so neither factor is skippable.
  if (account.role === "ADMIN" && process.env.ADMIN_OTP_DISABLED !== "1") {
    const wa = await getWhatsappSettings();
    if (wa.adminOtpEnabled) {
      // The admin-chosen number wins; otherwise fall back to the account's own.
      const phone = normalisePhone10(wa.adminOtpPhone || account.phone || "");
      if (phone.length !== 10) {
        throw new ApiError(
          "SERVICE_UNAVAILABLE",
          "2-step admin login is on but no WhatsApp number is set for the code. Add your number in Admin → WhatsApp, or turn 2-step login off.",
        );
      }

      if (!input.code) {
        // Step 1 — password was right: send the code, do NOT sign in yet.
        if (process.env.NODE_ENV === "production" && !isLiveMode(wa.enabled)) {
          throw new ApiError(
            "SERVICE_UNAVAILABLE",
            "Your admin code can't be sent because WhatsApp isn't live yet. Turn off 2-step login until WhatsApp is ready.",
          );
        }
        const issued = await issueOtp(phone, wa, account.id);
        if (!issued.ok || (process.env.NODE_ENV === "production" && issued.mock)) {
          throw new ApiError(
            "SERVICE_UNAVAILABLE",
            "We couldn't send your admin code on WhatsApp just now. Please try again in a moment.",
          );
        }
        return ok({
          twoFactorRequired: true,
          phoneMasked: maskPhone(phone),
          ttlMinutes: wa.otpTtlMinutes,
          resendSeconds: wa.otpResendSeconds,
          ...(process.env.NODE_ENV !== "production" ? { devCode: issued.code } : {}),
        });
      }

      // Step 2 — a code was supplied: it must be valid before any session exists.
      const result = await verifyOtp(phone, input.code, wa.otpMaxAttempts);
      if (!result.ok) {
        const msg =
          result.reason === "expired"
            ? "That code has expired. Sign in again to get a new one."
            : result.reason === "too_many"
              ? "Too many wrong codes. Sign in again to get a new one."
              : result.reason === "no_code"
                ? "No code is waiting. Sign in again to get a new one."
                : "That code is not right. Check it and try again.";
        throw new ApiError("UNAUTHORIZED", msg);
      }
      // Correct code — fall through and create the session below.
    }
  }

  await createSession(account.id, request.headers.get("user-agent"));

  // Carry anything added while signed out onto the account.
  await mergeGuestCart(account.id);

  return ok({
    user: {
      id: account.id,
      name: account.name,
      email: account.email,
      phone: account.phone,
      role: account.role,
    },
  });
});
