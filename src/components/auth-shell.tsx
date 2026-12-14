import Link from "next/link";
import { PortalStyles } from "@/components/portal-styles";

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="portal-page">
      <PortalStyles />
      <div className="portal-orb-left" aria-hidden="true" />
      <div className="portal-orb-right" aria-hidden="true" />

      <div className="portal-inner">
        <div className="portal-institution">
          <Link href="/auth/sign-in" className="portal-crest-link" aria-label="Back to sign in">
            <img
              src="/images/uhas-crest.png"
              alt="University of Health and Allied Sciences Crest"
              width={86}
              height={86}
              className="portal-crest-img"
            />
          </Link>
          <h1 className="portal-univ-title">University of Health and Allied Sciences</h1>
          <p className="portal-univ-sub">{subtitle}</p>
        </div>

        <div className="portal-form-stage">
          <div className="portal-form-card">
            <div className="portal-form-header" style={{ marginBottom: 18 }}>
              <h2>{title}</h2>
            </div>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
