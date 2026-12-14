import type { CSSProperties, ReactNode } from "react";

interface TextProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export function Eyebrow({ children, className = "", style }: TextProps) {
  return (
    <span className={`typo-eyebrow ${className}`.trim()} style={style}>
      {children}
    </span>
  );
}

export function DisplayHeading({
  children,
  as: Tag = "h1",
  className = "",
  style,
}: TextProps & { as?: "h1" | "h2" }) {
  return (
    <Tag className={`typo-display ${className}`.trim()} style={style}>
      {children}
    </Tag>
  );
}

export function SectionHeading({
  children,
  eyebrow,
  subtitle,
  as: Tag = "h2",
  className = "",
  style,
}: TextProps & { eyebrow?: string; subtitle?: string; as?: "h2" | "h3" }) {
  return (
    <div className={`typo-section-group ${className}`.trim()} style={style}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <Tag className="typo-section-title">{children}</Tag>
      {subtitle && <p className="typo-subtitle">{subtitle}</p>}
    </div>
  );
}

export function LeadText({ children, className = "", style }: TextProps) {
  return (
    <p className={`typo-lead ${className}`.trim()} style={style}>
      {children}
    </p>
  );
}

export function BodyText({
  children,
  muted = false,
  dense = false,
  className = "",
  style,
}: TextProps & { muted?: boolean; dense?: boolean }) {
  const classes = [
    "typo-body",
    muted ? "typo-body-muted" : "",
    dense ? "typo-body-dense" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <p className={classes} style={style}>
      {children}
    </p>
  );
}

export function MetricValue({
  value,
  unit,
  label,
  className = "",
  style,
}: {
  value: string | number;
  unit?: string;
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`typo-metric ${className}`.trim()} style={style}>
      {label && <span className="typo-metric-label">{label}</span>}
      <span className="typo-metric-value num">
        {value}
        {unit && <span className="typo-metric-unit"> {unit}</span>}
      </span>
    </div>
  );
}

export function MonoCode({ children, className = "", style }: TextProps) {
  return (
    <code className={`typo-mono ${className}`.trim()} style={style}>
      {children}
    </code>
  );
}
