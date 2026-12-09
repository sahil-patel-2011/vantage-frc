/** Soft-UI related surfaces for What’s new / product releases (never DEMO history). */
export const WHATS_NEW_RELATED_LINKS = [
  { id: "support", label: "Help & Support", href: "/support" },
  { id: "pricing", label: "Cost", href: "/pricing" },
  { id: "inbox", label: "Inbox", href: "/notifications" },
  { id: "preferences", label: "Notification settings", href: "/notifications/preferences" },
] as const;

export type WhatsNewRelatedId = (typeof WHATS_NEW_RELATED_LINKS)[number]["id"];

export type WhatsNewRelatedLink = {
  id: WhatsNewRelatedId;
  label: string;
  href: string;
};

/** Focused Soft-UI strip — Support · Pricing · Inbox · Prefs. */
export const WHATS_NEW_RELATED_INCLUDE: WhatsNewRelatedId[] = [
  "support",
  "pricing",
  "inbox",
  "preferences",
];

/** Cross-links for What’s new Soft-UI (never DEMO release cards). */
export function whatsNewRelatedLinks(options?: {
  active?: WhatsNewRelatedId;
  include?: WhatsNewRelatedId[];
}): WhatsNewRelatedLink[] {
  const include = options?.include ? new Set(options.include) : null;
  return WHATS_NEW_RELATED_LINKS.filter((link) => {
    if (link.id === options?.active) return false;
    if (include && !include.has(link.id)) return false;
    return true;
  }).map((link) => ({ id: link.id, label: link.label, href: link.href }));
}

export type WhatsNewNextAction = {
  id: string;
  label: string;
  detail: string;
  href: string;
  primary?: boolean;
};

/**
 * Soft-UI next actions for What’s new.
 * Empty stay empty until a real published product_releases row targets the user’s plan — never DEMO history.
 */
export function whatsNewNextActions(input: {
  releaseCount: number;
  unreadCount?: number;
  firstUnreadSlug?: string;
}): WhatsNewNextAction[] {
  if (!input.releaseCount || !input.unreadCount || !input.firstUnreadSlug) return [];
  return [{
    id: "unread",
    label: `Review ${input.unreadCount} unread release${input.unreadCount === 1 ? "" : "s"}`,
    detail: "Jump to the first unread release.",
    href: `#${encodeURIComponent(input.firstUnreadSlug)}`,
    primary: true,
  }];
}

/** Audience label for Soft-UI cards — blank-safe, never DEMO cohorts. */
export function formatReleaseAudience(audienceType: string): string {
  switch (audienceType) {
    case "all":
      return "All plans";
    case "paid":
      return "Paid plans";
    case "max":
      return "Max plans";
    case "plan_codes":
      return "Selected plans";
    default:
      return "Release";
  }
}

/** Published date for Soft-UI — blank until a real published_at exists. */
export function formatReleasePublishedAt(publishedAt: string | null | undefined): string | null {
  if (!publishedAt) return null;
  const date = new Date(publishedAt);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** Feature flags that are actually unlocked on this release — never invent DEMO flags. */
export function enabledReleaseFlags(flags: Record<string, boolean> | null | undefined): string[] {
  if (!flags) return [];
  return Object.keys(flags)
    .filter((key) => flags[key] === true)
    .sort();
}
