import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

type Common = {
  children: ReactNode;
  variant?: "primary" | "ghost";
  size?: "md" | "sm";
  /** Marketing enrol buttons only: the label rolls up to a second word. */
  rollingLabel?: string;
  busy?: boolean;
  block?: boolean;
  className?: string;
};

type ButtonProps = Common &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof Common> & { href?: undefined };

type LinkProps = Common & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof Common> & { href: string };

export type ButtonComponentProps = ButtonProps | LinkProps;

function classes(
  variant: Common["variant"],
  size: Common["size"],
  block: boolean,
  className: string | undefined,
): string {
  return [
    "fy-btn",
    variant === "ghost" ? "fy-btn--ghost" : null,
    size === "sm" ? "fy-btn--sm" : null,
    block ? "fy-btn--block" : null,
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Plain label, or the rolling one. Both are hidden while the button is busy. */
function Label({ children, rollingLabel }: { children: ReactNode; rollingLabel: string | undefined }) {
  if (rollingLabel === undefined) return <span className="fy-btn__text">{children}</span>;
  return (
    <>
      <span className="fy-roll">
        <span data-t={rollingLabel}>{children}</span>
      </span>
      <span className="fy-arr" aria-hidden="true">
        →
      </span>
    </>
  );
}

/** Renders an <a> when given href, a <button> otherwise. */
export function Button(props: ButtonComponentProps) {
  if (props.href !== undefined) {
    const {
      children,
      variant,
      size,
      rollingLabel,
      busy = false,
      block = false,
      className,
      href,
      ...rest
    } = props;
    const unavailable = rest["aria-disabled"] === true || rest["aria-disabled"] === "true";
    return (
      <a
        {...rest}
        href={unavailable ? undefined : href}
        className={classes(variant, size, block, className)}
        aria-busy={busy || undefined}
      >
        <Label rollingLabel={rollingLabel}>{children}</Label>
      </a>
    );
  }

  const {
    children,
    variant,
    size,
    rollingLabel,
    busy = false,
    block = false,
    className,
    type = "button",
    disabled = false,
    ...rest
  } = props;
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      className={classes(variant, size, block, className)}
      aria-busy={busy || undefined}
    >
      <Label rollingLabel={rollingLabel}>{children}</Label>
    </button>
  );
}
