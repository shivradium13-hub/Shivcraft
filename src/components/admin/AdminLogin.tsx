"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { AtIcon, AuthField, AuthPasswordField, LockIcon } from "@/components/auth/fields";
import { AuthShell } from "@/components/auth/AuthShell";

/**
 * The admin area's own sign-in. Rendered by the admin layout whenever the
 * visitor is not an admin, so /admin always asks for ADMIN credentials — kept
 * separate from the customer sign-in on the storefront (/login). A customer
 * account cannot get in here: if one signs in, it is logged straight back out.
 *
 * Two-step (2FA): when the admin has turned on "require an OTP on admin login",
 * the password step returns `twoFactorRequired` (no session yet) and a code is
 * sent to the admin's WhatsApp; the second step submits that code to finish.
 */
export function AdminLogin({ alreadyLoggedIn }: { alreadyLoggedIn: boolean }) {
  const [step, setStep] = useState<"creds" | "otp">("creds");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [phoneMasked, setPhoneMasked] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    alreadyLoggedIn ? "You are signed in as a customer. Use an admin account to open the admin panel." : null,
  );
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Count the resend cooldown down to zero.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  /** A customer account reached the admin sign-in: drop the session, reset. */
  function rejectNonAdmin() {
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setStep("creds");
    setCode("");
    setError("That is not an admin account. Use your admin email and password.");
  }

  async function postLogin(body: Record<string, string>) {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { res, json: await res.json().catch(() => null) };
  }

  async function submitCreds(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const { res, json } = await postLogin({ identifier, password });
      if (!res.ok) {
        setError(json?.error?.message ?? "Could not sign you in.");
        return;
      }
      if (json?.data?.twoFactorRequired) {
        setPhoneMasked(json.data.phoneMasked ?? null);
        setStep("otp");
        setCode("");
        setInfo(
          `We sent a 6-digit code on WhatsApp${json.data.phoneMasked ? ` to ${json.data.phoneMasked}` : ""}.`,
        );
        setCooldown(Number(json.data.resendSeconds) || 45);
        return;
      }
      if (json?.data?.user?.role !== "ADMIN") {
        rejectNonAdmin();
        return;
      }
      window.location.reload();
    } catch {
      setError("Network problem — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitOtp(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { res, json } = await postLogin({ identifier, password, code });
      if (!res.ok) {
        setError(json?.error?.message ?? "Could not verify the code.");
        return;
      }
      if (json?.data?.user?.role !== "ADMIN") {
        rejectNonAdmin();
        return;
      }
      window.location.reload();
    } catch {
      setError("Network problem — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (cooldown > 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { res, json } = await postLogin({ identifier, password });
      if (!res.ok) {
        setError(json?.error?.message ?? "Could not resend the code.");
        return;
      }
      if (json?.data?.twoFactorRequired) {
        setPhoneMasked(json.data.phoneMasked ?? null);
        setInfo(
          `New code sent on WhatsApp${json.data.phoneMasked ? ` to ${json.data.phoneMasked}` : ""}.`,
        );
        setCooldown(Number(json.data.resendSeconds) || 45);
      } else if (json?.data?.user?.role === "ADMIN") {
        window.location.reload();
      }
    } catch {
      setError("Network problem — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "otp") {
    return (
      <AuthShell title="Enter your code" subtitle="Two-step sign-in keeps the admin panel safe.">
        <form onSubmit={submitOtp} className="grid gap-4">
          {info ? (
            <p className="rounded-lg bg-sr-100 px-3 py-2 text-sm font-medium text-sr-700">{info}</p>
          ) : null}

          <AuthField
            id="admin-otp"
            label="6-digit code"
            icon={<LockIcon />}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="______"
          />

          {error ? (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy || code.length < 4}
            className="inline-flex items-center justify-center rounded-full bg-sr-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-sr-700 active:scale-[.99] disabled:opacity-60"
          >
            {busy ? "Verifying…" : "Verify & sign in"}
          </button>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={resend}
              disabled={busy || cooldown > 0}
              className="font-semibold text-sr-600 hover:underline disabled:text-sr-muted disabled:no-underline"
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("creds");
                setCode("");
                setError(null);
                setInfo(null);
              }}
              className="text-sr-muted hover:text-sr-600"
            >
              ← Use a different account
            </button>
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Admin sign in" subtitle="Staff only. Enter your admin email and password.">
      <form onSubmit={submitCreds} className="grid gap-4">
        <AuthField
          id="admin-identifier"
          label="Admin email"
          icon={<AtIcon />}
          type="text"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="you@example.com"
        />
        <AuthPasswordField
          id="admin-password"
          label="Password"
          icon={<LockIcon />}
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {error ? (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center rounded-full bg-sr-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-sr-700 active:scale-[.99] disabled:opacity-60"
        >
          {busy ? "Signing in…" : "Sign in to admin"}
        </button>

        <div className="flex items-center justify-between text-xs">
          <Link href="/forgot-password" className="font-semibold text-sr-600 hover:underline">
            Forgot password?
          </Link>
          <Link href="/" className="text-sr-muted hover:text-sr-600">
            Back to store
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
