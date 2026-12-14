"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { clearOfflineData } from "@/lib/offline/db";

export function SignOutButton() {
  const [pending, setPending] = useState(false);

  async function handleSignOut() {
    setPending(true);
    try {
      await clearOfflineData().catch(() => {});
      await authClient.signOut().catch(() => {});
    } finally {
      window.location.assign("/auth/sign-in");
    }
  }

  return (
    <button className="btn btn-secondary" type="button" onClick={handleSignOut} disabled={pending}>
      {pending ? "Signing out..." : "Sign Out"}
    </button>
  );
}
