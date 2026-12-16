import Link from "next/link";

export function UhasEmblem({ size = 34 }: { size?: number }) {
  return (
    <img
      src="/images/uhas-crest.png"
      alt="UHAS Crest"
      width={size}
      height={size}
      className="uhas-emblem-img"
      style={{ width: size, height: size, objectFit: "contain", display: "block", flexShrink: 0 }}
    />
  );
}

export function UhasFullLogo({
  height = 50,
  className = "uhas-logo-img",
}: {
  height?: number;
  className?: string;
}) {
  const width = Math.round(height * (912 / 259));
  return (
    <img
      src="/images/uhas-logo.png"
      alt="University of Health and Allied Sciences - Health for Development"
      width={width}
      height={height}
      className={className}
    />
  );
}

export function UhasFleetLockup({
  href = "/",
  subtitle = "Fleet & Driver Activity",
}: {
  href?: string;
  subtitle?: string | null;
}) {
  return (
    <Link href={href} className="fleet-lockup">
      <UhasEmblem size={32} />
      <span className="fleet-lockup-text">
        <span className="fleet-lockup-title">UHAS Fleet</span>
        {subtitle && <span className="fleet-lockup-sub">{subtitle}</span>}
      </span>
    </Link>
  );
}

export function BrandHeader({
  href = "/",
  subtitle = "Fleet & Driver Activity",
  rightSlot,
}: {
  href?: string;
  subtitle?: string | null;
  rightSlot?: React.ReactNode;
}) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href={href} className="brand-lockup" aria-label="University of Health and Allied Sciences">
          <UhasFullLogo height={50} />
        </Link>
        <div className="topbar-right" style={{ gap: 18 }}>
          {rightSlot && (
            <>
              <div className="row topbar-actions" style={{ gap: 12 }}>
                {rightSlot}
              </div>
              <span className="topbar-divider" aria-hidden="true" />
            </>
          )}
          <UhasFleetLockup href={href} subtitle={subtitle} />
        </div>
      </div>
    </header>
  );
}
