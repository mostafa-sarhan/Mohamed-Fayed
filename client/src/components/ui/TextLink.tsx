import type { AnchorHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  children: ReactNode;
  /** An in-app route ("/design") routes client-side; anything else is a plain link. */
  href: string;
  className?: string;
};

export function TextLink({ children, href, className, ...rest }: Props) {
  const classes = ["fy-link", className].filter(Boolean).join(" ");
  const isInternal = href.startsWith("/") && !href.startsWith("//");

  if (isInternal) {
    return (
      <Link {...rest} to={href} className={classes}>
        {children}
      </Link>
    );
  }

  return (
    <a {...rest} href={href} className={classes}>
      {children}
    </a>
  );
}
