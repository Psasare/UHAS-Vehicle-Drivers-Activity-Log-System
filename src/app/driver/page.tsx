import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { syncFleetUser } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { DriverConsole } from "./driver-console";

export const dynamic = "force-dynamic";

export default async function DriverPage() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    redirect("/auth/sign-in");
  }

  const user = await syncFleetUser(session.user);

  return (
    <>
      <BrandHeader
        href="/dashboard"
        subtitle={`Driver · ${user.full_name}`}
        rightSlot={
          <>
            <Link className="btn btn-secondary" href="/profile">
              My profile
            </Link>
            <Link className="btn btn-secondary" href="/driver/fuel">
              Log fuel
            </Link>
            <Link className="btn btn-secondary" href="/dashboard">
              Dashboard
            </Link>
            <SignOutButton />
          </>
        }
      />

      <main className="container-narrow">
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
