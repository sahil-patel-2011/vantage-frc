import { Children, type ReactNode } from "react";
import { breadcrumbForPath } from "../../lib/nav/product-nav";
import { PageToolbar } from "./page-toolbar";

type PageHeaderProps = {
  /** Explicit crumb trail. Prefer this or `navPath`, not both. */
  breadcrumbs?: ReactNode;
  /** When set, breadcrumbs default to `Group / Label` from product nav. */
  navPath?: string;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
};

/** The heading supplies the current place. Only trim a plain-text copy of it;
 * a caller's links, custom trail and labels such as "I/O" are left alone. */
function parentTrail(trail: ReactNode, title: ReactNode): ReactNode {
  if (typeof trail !== "string" || typeof title !== "string") return trail;
  const parts = trail.trim().split(/\s+\/\s+|\s*›\s*/);
  if (parts.at(-1)?.toLowerCase() !== title.trim().toLowerCase()) return trail;
  return parts.slice(0, -1).join(" / ");
}

export function PageHeader({ breadcrumbs, navPath, title, description, children, className }: PageHeaderProps) {
  const crumb = parentTrail(breadcrumbs ?? (navPath ? breadcrumbForPath(navPath) : null), title);
  const toolbarLabel = typeof title === "string" ? title : "Page";
  const hasToolbar = Children.toArray(children).length > 0;
  return (
    <header className={["app-page-header", "scan-header", className].filter(Boolean).join(" ")}>
      <div>
        {crumb ? <span className="breadcrumbs">{crumb}</span> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {hasToolbar ? <PageToolbar className="app-page-actions" label={toolbarLabel}>{children}</PageToolbar> : null}
    </header>
  );
}
