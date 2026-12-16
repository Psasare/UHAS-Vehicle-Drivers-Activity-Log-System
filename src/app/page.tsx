import Link from "next/link";
import { auth } from "@/lib/auth/server";
import { BrandHeader } from "@/components/uhas-brand";
import { SignOutButton } from "@/app/dashboard/sign-out-button";
import { LandingHero } from "@/components/landing-hero";
import { LandingFeatures } from "@/components/landing-features";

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

      <LandingHero isSignedIn={isSignedIn} />
      <LandingFeatures />
    </>
  );
}
