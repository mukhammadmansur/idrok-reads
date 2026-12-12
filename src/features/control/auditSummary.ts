import type { ControlAuditEntry } from "../../lib/api";

/**
 * Turns an /api/control/audit row into one plain Uzbek sentence.
 *
 * The journal used to print the raw payload (`{"plans":["oilaviy"],…}`), which
 * every staff reader mistook for a broken page. Nothing here fetches: the panel
 * already loaded the plan and item names, so slugs (`kitty-bogi`) become the same
 * label the book card shows («Kitty va Sehrli Bog‘»). Old rows that were written
 * before the payload carried names fall back to those lookup maps, and only then
 * to the slug itself.
 */

export type AuditNames = {
  /** plan slug → display name */
  plans?: Record<string, string>;
  /** story id or theme key → display title */
  items?: Record<string, string>;
};

export type AuditGroup =
  | "subscription"
  | "entitlement"
  | "request"
  | "user"
  | "pricing"
  | "content"
  | "other";

const GROUP_LABELS: Record<AuditGroup, string> = {
  subscription: "Obunalar",
  entitlement: "Ruxsatlar",
  request: "Arizalar",
  user: "Foydalanuvchilar",
  pricing: "Tariflar",
  content: "Kontent",
  other: "Boshqalar",
};

/** Filter chips and the "Turi" column both use these words. */
export const GROUP_NAMES = GROUP_LABELS;

export function auditGroup(action: string): AuditGroup {
  if (action.startsWith("subscription.")) return "subscription";
  if (action.startsWith("entitlement.")) return "entitlement";
  if (action.startsWith("request.")) return "request";
  if (action.startsWith("user.")) return "user";
  if (action.startsWith("plan.") || action.startsWith("theme_price.")) {
    return "pricing";
  }
  if (action.startsWith("story.")) return "content";
  return "other";
}

export function auditGroupLabel(action: string): string {
  return GROUP_LABELS[auditGroup(action)];
}

/** dd.MM.yyyy HH:mm in the visitor's own timezone, like the rest of the panel. */
export function formatAuditDate(isoValue: string | null | undefined): string {
  if (!isoValue) return "—";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function shortDate(isoValue: unknown): string | null {
  return typeof isoValue === "string" && isoValue
    ? formatAuditDate(isoValue).slice(0, 10)
    : null;
}

/** The same wording as the two-click dialogs, so the journal matches the form. */
export function auditPeriod(
  days: unknown,
  kind: "subscription" | "item" = "subscription",
): string | null {
  if (kind === "item" && days === null) return "doimiy";
  if (typeof days !== "number" || !Number.isFinite(days) || days <= 0)
    return null;
  if (kind === "item") return `${days} kun`;
  if (days === 30) return "1 oy";
  if (days === 90) return "3 oy";
  if (days === 365) return "1 yil";
  return `${days} kun`;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function planName(value: unknown, names: AuditNames): string | null {
  const slug = text(value);
  if (!slug) return null;
  return names.plans?.[slug] ?? slug;
}

function itemTitle(key: unknown, names: AuditNames): string | null {
  const slug = text(key);
  if (!slug) return null;
  return names.items?.[slug] ?? slug;
}

function join(parts: (string | null)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** One readable line for the journal table. Never contains JSON braces. */
export function describeAudit(
  entry: Pick<ControlAuditEntry, "action" | "detail">,
  names: AuditNames = {},
): string {
  const detail = entry.detail ?? {};
  switch (entry.action) {
    case "subscription.grant": {
      const plan = planName(detail.planName ?? detail.plan, names);
      const period = auditPeriod(detail.days, "subscription");
      const tail = period ? ` · ${period}` : "";
      // A staff grant that closed an earlier staff grant reads as a swap.
      if (listOf(detail.replaced).length > 0) {
        const previous = planName(
          detail.previousPlanName ?? detail.previousPlan,
          names,
        );
        if (previous && previous !== plan) {
          return `Obuna almashtirildi: ${previous} → ${plan ?? "—"}${tail}`;
        }
      }
      return join([
        `Obuna berildi${plan ? `: ${plan}` : ""}`,
        period && `· ${period}`,
      ]);
    }
    case "subscription.cancel": {
      const names_ = listOf(detail.planNames)
        .concat(listOf(detail.plans))
        .map((value) => planName(value, names))
        .filter(
          (value, index, all): value is string =>
            Boolean(value) && all.indexOf(value) === index,
        );
      return names_.length
        ? `Obuna bekor qilindi: ${names_.join(", ")}`
        : "Obuna bekor qilindi";
    }
    case "entitlement.grant": {
      const isTheme = detail.kind === "theme";
      const title = itemTitle(detail.title ?? detail.key, names);
      const period = auditPeriod(
        detail.days === undefined ? null : detail.days,
        "item",
      );
      const ends = period === "doimiy" ? null : shortDate(detail.expiresAt);
      return join([
        `${isTheme ? "Olam" : "Kitob"} ochildi${title ? `: ${title}` : ""}`,
        period && `· ${period}`,
        ends && `(tugash: ${ends})`,
      ]);
    }
    case "entitlement.revoke": {
      const isTheme = detail.kind === "theme";
      const title = itemTitle(detail.title ?? detail.key, names);
      return join([
        isTheme
          ? `Olam ruxsati bekor qilindi${title ? `: ${title}` : ""}`
          : `Ruxsat bekor qilindi${title ? `: ${title}` : ""}`,
      ]);
    }
    case "request.approve": {
      const plan = planName(detail.planName ?? detail.plan, names);
      return `Do‘kon arizasi tasdiqlandi${plan ? `: ${plan}` : ""}`;
    }
    case "request.reject": {
      const plan = planName(detail.planName ?? detail.plan, names);
      return `Do‘kon arizasi rad etildi${plan ? ` (${plan})` : ""}`;
    }
    case "user.create": {
      const plan = planName(detail.planName ?? detail.plan, names);
      return `Yangi foydalanuvchi yaratildi${plan ? ` · ${plan}` : ""}`;
    }
    case "user.reset_password":
      return "Parol yangilandi, eski sessiyalar yopildi";
    case "plan.create":
      return `Tarif qo‘shildi${text(detail.name) ? `: ${text(detail.name)}` : ""}`;
    case "plan.update":
      return `Tarif tahrirlandi: ${planName(detail.slug, names) ?? "—"}`;
    case "theme_price.update":
      return `Olam narxi o‘zgartirildi: ${itemTitle(detail.theme, names) ?? "—"}`;
    case "story.create":
      return `Kitob qo‘shildi: ${text(detail.title) ?? itemTitle(detail.story, names) ?? "—"}`;
    case "story.update":
      return `Kitob tahrirlandi: ${text(detail.title) ?? itemTitle(detail.story, names) ?? "—"}`;
    case "story.delete":
      return `Kitob o‘chirildi: ${text(detail.title) ?? itemTitle(detail.story, names) ?? "—"}`;
    default:
      return "Boshqa o‘zgarish qayd etildi";
  }
}

/**
 * "Kimga" cell. New rows carry a name/phone snapshot in the payload, so the
 * label survives even if the family's account is deleted later; older rows only
 * have the foreign key the API already resolved into `targetUser`.
 */
export function auditTargetLabel(entry: ControlAuditEntry): string | null {
  const stored =
    entry.detail &&
    typeof entry.detail.target === "object" &&
    entry.detail.target
      ? (entry.detail.target as Record<string, unknown>)
      : null;
  const name =
    text(entry.targetName) ??
    text(stored?.name) ??
    (entry.targetUser ? text(entry.targetUser) : null);
  const phone =
    text(entry.targetPhone) ?? text(stored?.phone) ?? text(entry.targetEmail);
  if (!name && !phone) return null;
  if (name && phone && name !== phone) return `${name} · ${phone}`;
  return name ?? phone;
}

/** Pretty JSON for the collapsed "Batafsil" block. */
export function rawAuditDetail(
  detail: Record<string, unknown> | null | undefined,
): string {
  if (!detail || Object.keys(detail).length === 0) return "—";
  try {
    return JSON.stringify(detail, null, 2);
  } catch {
    return String(detail);
  }
}
