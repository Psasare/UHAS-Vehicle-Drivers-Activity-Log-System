import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { syncFleetUser } from "@/lib/db";
import { BrandHeader } from "@/components/uhas-brand";
import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { ExpensesConsole } from "./expenses-console";

export const dynamic = "force-dynamic";

export default async function DriverExpensesPage() {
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
            <Link className="nav-pill" href="/driver">
              Daily activity
            </Link>
            <Link className="nav-pill" href="/driver/fuel">
              Fuel log
            </Link>
            <Link className="nav-pill nav-pill-active" href="/driver/expenses" aria-current="page">
              Vehicle expenses
            </Link>
          </div>
        </div>

        <ExpensesConsole />
      </main>
    </>
  );
}
