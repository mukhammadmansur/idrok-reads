import { describe, expect, it } from "vitest";
import type { ControlAuditEntry } from "../../lib/api";
import {
  auditGroup,
  auditGroupLabel,
  auditPeriod,
  auditTargetLabel,
  describeAudit,
  formatAuditDate,
  rawAuditDetail,
  type AuditNames,
} from "./auditSummary";

/** Local wall-clock ISO, because the panel formats in the visitor's timezone. */
const at = (year: number, month: number, day: number, hour = 10, minute = 30) =>
  new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();

const names: AuditNames = {
  plans: { oilaviy: "Oilaviy", "premium-oila": "Premium oila", vip: "VIP" },
  items: {
    "kitty-bogi": "Kitty va Sehrli Bog‘",
    "oy-dosti": "Oyga maktub",
    ghost: "Arvoh qaroqchilar",
  },
};

const entry = (
  action: string,
  detail: Record<string, unknown>,
  extra: Partial<ControlAuditEntry> = {},
): ControlAuditEntry =>
  ({
    id: 1,
    actor: "staff@example.invalid",
    action,
    targetUser: null,
    detail,
    createdAt: at(2026, 12, 9, 14, 5),
    ...extra,
  }) as ControlAuditEntry;

describe("describeAudit — subscription rows", () => {
  it("reads a fresh grant as a plain sentence with the dialog's own wording", () => {
    expect(
      describeAudit(
        entry("subscription.grant", {
          plan: "premium-oila",
          planName: "Premium oila",
          days: 90,
          replaced: [],
        }),
        names,
      ),
    ).toBe("Obuna berildi: Premium oila · 3 oy");
  });

  it("says the plan was swapped when an earlier staff grant was closed", () => {
    expect(
      describeAudit(
        entry("subscription.grant", {
          plan: "premium-oila",
          planName: "Premium oila",
          days: 30,
          replaced: [5],
          previousPlan: "oilaviy",
          previousPlanName: "Oilaviy",
        }),
        names,
      ),
    ).toBe("Obuna almashtirildi: Oilaviy → Premium oila · 1 oy");
  });

  it("resolves a slug for rows written before the payload carried names", () => {
    expect(
      describeAudit(
        entry("subscription.grant", { plan: "oilaviy", replaced: [] }),
        names,
      ),
    ).toBe("Obuna berildi: Oilaviy");
  });

  it("keeps a plan the pricing list no longer knows instead of hiding it", () => {
    expect(
      describeAudit(
        entry("subscription.grant", { plan: "tajriba", replaced: [] }),
        names,
      ),
    ).toBe("Obuna berildi: tajriba");
  });

  it("lists every plan a cancel closed, without duplicates", () => {
    expect(
      describeAudit(
        entry("subscription.cancel", {
          planNames: ["Premium oila", "Oilaviy"],
          plans: ["premium-oila", "oilaviy"],
          subscriptions: [7, 5],
        }),
        names,
      ),
    ).toBe("Obuna bekor qilindi: Premium oila, Oilaviy");
    expect(
      describeAudit(entry("subscription.cancel", { plans: ["vip"] }), names),
    ).toBe("Obuna bekor qilindi: VIP");
    expect(describeAudit(entry("subscription.cancel", {}), names)).toBe(
      "Obuna bekor qilindi",
    );
  });
});

describe("describeAudit — entitlement rows", () => {
  it("names the book and shows when the grant ends", () => {
    expect(
      describeAudit(
        entry("entitlement.grant", {
          kind: "story",
          key: "kitty-bogi",
          days: 30,
          expiresAt: at(2027, 1, 9, 10, 30),
        }),
        names,
      ),
    ).toBe("Kitob ochildi: Kitty va Sehrli Bog‘ · 30 kun (tugash: 09.01.2027)");
  });

  it("calls a permanent grant doimiy and drops the end date", () => {
    expect(
      describeAudit(
        entry("entitlement.grant", {
          kind: "theme",
          key: "ghost",
          days: null,
          expiresAt: null,
        }),
        names,
      ),
    ).toBe("Olam ochildi: Arvoh qaroqchilar · doimiy");
  });

  it("prefers the title stored in the payload over the lookup map", () => {
    expect(
      describeAudit(
        entry("entitlement.grant", {
          kind: "story",
          key: "kitty-bogi",
          title: "Kitty va Sehrli Bog‘ (yangi nom)",
          days: 90,
        }),
        names,
      ),
    ).toBe("Kitob ochildi: Kitty va Sehrli Bog‘ (yangi nom) · 90 kun");
  });

  it("still reads a book that was deleted from the catalog", () => {
    expect(
      describeAudit(
        entry("entitlement.grant", {
          kind: "story",
          key: "yoqolgan-kitob",
          days: 30,
        }),
        names,
      ),
    ).toBe("Kitob ochildi: yoqolgan-kitob · 30 kun");
  });

  it("reads a revoke as the staff action it was", () => {
    expect(
      describeAudit(
        entry("entitlement.revoke", { kind: "story", key: "oy-dosti" }),
        names,
      ),
    ).toBe("Ruxsat bekor qilindi: Oyga maktub");
    expect(
      describeAudit(
        entry("entitlement.revoke", { kind: "theme", key: "ghost" }),
        names,
      ),
    ).toBe("Olam ruxsati bekor qilindi: Arvoh qaroqchilar");
  });
});

describe("describeAudit — the rest of the journal", () => {
  it("covers requests, users, pricing and content actions", () => {
    expect(
      describeAudit(entry("request.approve", { plan: "oilaviy" }), names),
    ).toBe("Do‘kon arizasi tasdiqlandi: Oilaviy");
    expect(describeAudit(entry("request.reject", { plan: null }), names)).toBe(
      "Do‘kon arizasi rad etildi",
    );
    expect(describeAudit(entry("user.create", { plan: "vip" }), names)).toBe(
      "Yangi foydalanuvchi yaratildi · VIP",
    );
    expect(describeAudit(entry("user.reset_password", {}), names)).toBe(
      "Parol yangilandi, eski sessiyalar yopildi",
    );
    expect(
      describeAudit(
        entry("plan.create", { slug: "yillik", name: "Yillik", price: 99000 }),
        names,
      ),
    ).toBe("Tarif qo‘shildi: Yillik");
    expect(
      describeAudit(
        entry("plan.update", { slug: "oilaviy", changed: ["price"] }),
        names,
      ),
    ).toBe("Tarif tahrirlandi: Oilaviy");
    expect(
      describeAudit(
        entry("theme_price.update", { theme: "ghost", price: 12000 }),
        names,
      ),
    ).toBe("Olam narxi o‘zgartirildi: Arvoh qaroqchilar");
    expect(
      describeAudit(
        entry("story.create", {
          story: "kitty-bogi",
          title: "Kitty va Sehrli Bog‘",
        }),
        names,
      ),
    ).toBe("Kitob qo‘shildi: Kitty va Sehrli Bog‘");
    expect(
      describeAudit(entry("story.update", { story: "kitty-bogi" }), names),
    ).toBe("Kitob tahrirlandi: Kitty va Sehrli Bog‘");
    expect(
      describeAudit(entry("story.delete", { story: "kitty-bogi" }), names),
    ).toBe("Kitob o‘chirildi: Kitty va Sehrli Bog‘");
  });

  it("uses the plan name stored in the payload when the plan was renamed", () => {
    expect(
      describeAudit(
        entry("request.approve", {
          plan: "oilaviy",
          planName: "Oilaviy (eski tarif)",
        }),
        names,
      ),
    ).toBe("Do‘kon arizasi tasdiqlandi: Oilaviy (eski tarif)");
    expect(
      describeAudit(
        entry("request.reject", { plan: "vip", planName: "VIP" }),
        names,
      ),
    ).toBe("Do‘kon arizasi rad etildi (VIP)");
    expect(
      describeAudit(
        entry("user.create", { plan: "vip", planName: "VIP oylik" }),
        names,
      ),
    ).toBe("Yangi foydalanuvchi yaratildi · VIP oylik");
  });

  it("falls back to a generic line for an action it has never seen", () => {
    expect(describeAudit(entry("billing.refund", { invoice: 42 }), names)).toBe(
      "Boshqa o‘zgarish qayd etildi",
    );
    expect(describeAudit(entry("", {}), names)).toBe(
      "Boshqa o‘zgarish qayd etildi",
    );
  });

  it("never prints a JSON brace, whatever the payload holds", () => {
    const rows = [
      entry("subscription.grant", {
        plan: "oilaviy",
        replaced: [1, 2],
        weird: { a: [1] },
      }),
      entry("subscription.cancel", { plans: ["oilaviy"], subscriptions: [5] }),
      entry("entitlement.grant", {
        kind: "story",
        key: "kitty-bogi",
        days: 30,
        note: "x",
      }),
      entry("entitlement.revoke", { kind: "theme", key: "ghost" }),
      entry("brand.new.thing", { deep: { nested: true } }),
    ];
    for (const row of rows) {
      const line = describeAudit(row, names);
      expect(line).not.toMatch(/[{}[\]"]/);
      expect(line.length).toBeGreaterThan(5);
    }
  });

  it("works without any name lookup at all", () => {
    expect(
      describeAudit(entry("subscription.grant", { plan: "oilaviy", days: 30 })),
    ).toBe("Obuna berildi: oilaviy · 1 oy");
  });
});

describe("auditPeriod", () => {
  it("maps the dialog chips to the same words", () => {
    expect(auditPeriod(30)).toBe("1 oy");
    expect(auditPeriod(90)).toBe("3 oy");
    expect(auditPeriod(365)).toBe("1 yil");
    expect(auditPeriod(21)).toBe("21 kun");
  });

  it("treats an entitlement differently from a subscription", () => {
    expect(auditPeriod(null, "item")).toBe("doimiy");
    expect(auditPeriod(30, "item")).toBe("30 kun");
    expect(auditPeriod(30, "subscription")).toBe("1 oy");
  });

  it("ignores missing or impossible durations", () => {
    expect(auditPeriod(undefined)).toBeNull();
    expect(auditPeriod(0)).toBeNull();
    expect(auditPeriod(-5)).toBeNull();
    expect(auditPeriod("30")).toBeNull();
    expect(auditPeriod(undefined, "item")).toBeNull();
  });
});

describe("auditGroup", () => {
  it("buckets every action family for the filter chips", () => {
    expect(auditGroup("subscription.grant")).toBe("subscription");
    expect(auditGroup("entitlement.revoke")).toBe("entitlement");
    expect(auditGroup("request.approve")).toBe("request");
    expect(auditGroup("user.create")).toBe("user");
    expect(auditGroup("plan.update")).toBe("pricing");
    expect(auditGroup("theme_price.update")).toBe("pricing");
    expect(auditGroup("story.create")).toBe("content");
    expect(auditGroup("whatever.else")).toBe("other");
    expect(auditGroupLabel("subscription.grant")).toBe("Obunalar");
    expect(auditGroupLabel("whatever.else")).toBe("Boshqalar");
  });
});

describe("auditTargetLabel", () => {
  it("shows name and phone for the new payload", () => {
    expect(
      auditTargetLabel(
        entry(
          "subscription.grant",
          { target: { name: "Aziza", phone: "+998901112233" } },
          {
            targetName: "Aziza",
            targetPhone: "+998901112233",
          },
        ),
      ),
    ).toBe("Aziza · +998901112233");
  });

  it("falls back to the identifier the API resolved for old rows", () => {
    expect(
      auditTargetLabel(
        entry("request.approve", {}, { targetUser: "+998901112233" }),
      ),
    ).toBe("+998901112233");
  });

  it("reads the payload snapshot when the account row is gone", () => {
    expect(
      auditTargetLabel(
        entry("subscription.grant", {
          target: { name: "", phone: "+998903334455" },
        }),
      ),
    ).toBe("+998903334455");
  });

  it("returns nothing when the row truly has no target", () => {
    expect(
      auditTargetLabel(entry("plan.update", { slug: "oilaviy" })),
    ).toBeNull();
  });
});

describe("formatAuditDate and rawAuditDetail", () => {
  it("prints day.month.year with the clock", () => {
    expect(formatAuditDate(at(2026, 12, 9, 14, 5))).toBe("09.12.2026 14:05");
    expect(formatAuditDate(at(2027, 1, 9, 0, 0))).toBe("09.01.2027 00:00");
  });

  it("is safe on missing or broken values", () => {
    expect(formatAuditDate(null)).toBe("—");
    expect(formatAuditDate(undefined)).toBe("—");
    expect(formatAuditDate("not-a-date")).toBe("—");
  });

  it("pretty-prints the payload only for the collapsed block", () => {
    expect(rawAuditDetail({ plan: "oilaviy" })).toBe(
      '{\n  "plan": "oilaviy"\n}',
    );
    expect(rawAuditDetail({})).toBe("—");
    expect(rawAuditDetail(null)).toBe("—");
  });
});
