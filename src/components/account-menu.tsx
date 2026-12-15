"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Car, LayoutDashboard, LogOut, ShieldCheck, UserCircle } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { clearOfflineData } from "@/lib/offline/db";
import { clearTabSessionMarker } from "@/components/session-tab-guard";
import { DropdownMenu, type DropdownMenuOption } from "@/components/ui/dropdown-menu";

export function AccountMenu({
  label = "Account",
  role,
}: {
  label?: string;
  role?: string | null;
}) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const isAdminViewer = Boolean(role && role !== "driver");

  async function handleSignOut() {
    setSigningOut(true);
    try {
      clearTabSessionMarker();
      await clearOfflineData().catch(() => {});
      await authClient.signOut().catch(() => {});
    } finally {
      window.location.assign("/auth/sign-in");
    }
  }

  const options: DropdownMenuOption[] = [
    {
      label: "My profile",
      Icon: <UserCircle size={15} />,
      onClick: () => router.push("/profile"),
    },
    {
      label: "Dashboard",
      Icon: <LayoutDashboard size={15} />,
      onClick: () => router.push("/dashboard"),
    },
    {
      label: "Driver logbook",
      Icon: <Car size={15} />,
      onClick: () => router.push("/driver"),
    },
    ...(isAdminViewer
      ? [
          {
            label: "Fleet admin",
            Icon: <ShieldCheck size={15} />,
            onClick: () =>
              router.push(
                role === "supervisory_admin" || role === "it_admin" ? "/admin/users" : "/admin/vehicles"
              ),
          },
        ]
      : []),
    {
      label: signingOut ? "Signing out..." : "Sign out",
      Icon: <LogOut size={15} />,
      tone: "danger",
      disabled: signingOut,
      onClick: () => {
        void handleSignOut();
      },
    },
  ];

  return (
    <DropdownMenu options={options} ariaLabel="Account navigation menu" disabled={signingOut}>
      {signingOut ? "Signing out..." : label}
    </DropdownMenu>
  );
}
