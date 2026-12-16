import Link from "next/link";
import { auth } from "@/lib/auth/server";
import { BrandHeader } from "@/components/uhas-brand";
import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { LandingShowcase } from "@/components/landing-showcase";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { data: session } = await auth.getSession();
  const isSignedIn = Boolean(session?.user);

  return (
    <>
      <BrandHeader
        subtitle={isSignedIn ? "Fleet & Driver Activity" : null}
        rightSlot={
          isSignedIn ? (
            <>
              <Link className="btn btn-secondary" href="/driver">
                Driver logbook
              </Link>
              <Link className="btn" href="/dashboard">
                Open dashboard
              </Link>
              <SignOutButton />
            </>
          ) : undefined
        }
      />

      <LandingShowcase isSignedIn={isSignedIn} />
    </>
  );
}
