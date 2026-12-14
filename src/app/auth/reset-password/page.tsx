"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { AuthShell } from "@/components/auth-shell";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";
  const urlError = searchParams.get("error")?.trim() || "";

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    urlError ? "This password reset link is invalid or has expired. Request a new link below." : null
  );
  const [pending, setPending] = useState(false);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setPending(true);

    try {
      const result = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (result.error) {
        setError(result.error.message || "Could not send password reset request.");
        return;
      }
      setMessage("If that email is registered, a password reset link has been sent to your inbox.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send password reset request.");
    } finally {
      setPending(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setPending(true);
    try {
      const result = await authClient.resetPassword({
        newPassword,
        token,
      });
      if (result.error) {
        setError(result.error.message || "Could not reset password. The link may have expired.");
        return;
      }
      setMessage("Your password has been updated. Redirecting to sign in...");
      setTimeout(() => {
        router.push("/auth/sign-in");
      }, 1400);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setPending(false);
    }
  }

  if (token) {
    return (
      <AuthShell title="Set a new password" subtitle="Choose a strong password of at least 8 characters.">
        <form onSubmit={handleConfirmReset}>
          <div className="field">
            <label htmlFor="new-password">New password</label>
            <input
              id="new-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="confirm-password">Confirm new password</label>
            <input
              id="confirm-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p style={{ color: "var(--accent-primary)", fontSize: "0.88rem", fontWeight: 600 }}>{message}</p>
          )}

          <button className="btn btn-lg" type="submit" disabled={pending}>
            {pending ? "Updating password..." : "Update password"}
          </button>
        </form>

        <p className="muted" style={{ marginTop: 18, marginBottom: 0, textAlign: "center" }}>
          <Link href="/auth/sign-in" style={{ fontWeight: 600 }}>
            Back to sign in
          </Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Reset password" subtitle="Enter your account email to receive a password recovery link.">
      <form onSubmit={handleRequestReset}>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p style={{ color: "var(--accent-primary)", fontSize: "0.88rem", fontWeight: 600 }}>{message}</p>
        )}

        <button className="btn btn-lg" type="submit" disabled={pending}>
          {pending ? "Sending link..." : "Send reset link"}
        </button>
      </form>

      <p className="muted" style={{ marginTop: 18, marginBottom: 0, textAlign: "center" }}>
        Remembered it?{" "}
        <Link href="/auth/sign-in" style={{ fontWeight: 600 }}>
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthShell title="Reset password" subtitle="Loading recovery form...">
          <p className="muted" style={{ textAlign: "center" }}>
            Loading...
          </p>
        </AuthShell>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
