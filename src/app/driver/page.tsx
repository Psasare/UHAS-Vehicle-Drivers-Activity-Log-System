import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { syncFleetUser } from "@/lib/db";
import { getFullUserProfile } from "@/lib/user-profile";
import { BrandHeader } from "@/components/uhas-brand";
import { AccountMenu } from "@/components/account-menu";
import { UserProfileCard } from "@/components/user-profile-card";
import { DriverConsole } from "./driver-console";

export const dynamic = "force-dynamic";

export default async function DriverPage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  const user = await syncFleetUser(session.user);
  const fullProfile = await getFullUserProfile(user.id);

  return (
    <>
      <BrandHeader
        href="/dashboard"
        subtitle={`Driver · ${user.full_name}`}
        rightSlot={<AccountMenu label={user.full_name} role={user.role} />}
      />

      <main className="container-narrow">
        {fullProfile && <UserProfileCard profile={fullProfile} variant="compact" />}

        <div style={{ marginBottom: 18 }}>
          <div className="nav-rail" style={{ width: "fit-content" }}>
            <Link className="nav-pill nav-pill-active" href="/driver" aria-current="page">
              Daily activity
            </Link>
            <Link className="nav-pill" href="/driver/fuel">
              Fuel log
            </Link>
            <Link className="nav-pill" href="/driver/expenses">
              Vehicle expenses
            </Link>
          </div>
        </div>

        <DriverConsole />
      </main>
    </>
  );
}
