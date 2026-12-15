import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { syncFleetUser } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { AccountMenu } from "@/components/account-menu";
import { FuelConsole } from "./fuel-console";

export const dynamic = "force-dynamic";

export default async function DriverFuelPage() {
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
        rightSlot={<AccountMenu label={user.full_name} role={user.role} />}
      />

      <main className="container-narrow">
        <div style={{ marginBottom: 18 }}>
          <div className="nav-rail" style={{ width: "fit-content" }}>
            <Link className="nav-pill" href="/driver">
              Daily activity
            </Link>
            <Link className="nav-pill nav-pill-active" href="/driver/fuel" aria-current="page">
              Fuel log
            </Link>
            <Link className="nav-pill" href="/driver/expenses">
              Vehicle expenses
            </Link>
          </div>
        </div>

        <FuelConsole />
      </main>
    </>
  );
}
