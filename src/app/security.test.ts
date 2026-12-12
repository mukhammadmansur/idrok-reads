import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The Vite app is served by Vercel, not Django, so its headers come from this
 * file. The CSP must cover the two third-party surfaces the app really uses
 * (Google Sign-In and the YouTube-nocookie player) while denying framing.
 */
const config = JSON.parse(
  readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"),
);

const globalRule = config.headers.find(
  (rule: { source: string }) => rule.source === "/(.*)",
);

const headers = new Map<string, string>(
  (globalRule?.headers ?? []).map((header: { key: string; value: string }) => [
    header.key.toLowerCase(),
    header.value,
  ]),
);

const csp = headers.get("content-security-policy") ?? "";

describe("vercel security headers", () => {
  it("applies the baseline headers to every path", () => {
    expect(globalRule).toBeTruthy();
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("x-frame-options")).toBe("DENY");
  });

  it("denies framing at the CSP level as well", () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it("keeps Google Sign-In and the video player working", () => {
    expect(csp).toContain("script-src 'self' https://accounts.google.com");
    expect(csp).toContain("https://accounts.google.com");
    expect(csp).toContain("https://www.youtube-nocookie.com");
    // React sets inline style attributes all over the design system.
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  });

  it("does not require eval or a wildcard script source", () => {
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toMatch(/script-src[^;]*\*/);
  });

  it("keeps the long-lived asset cache rule", () => {
    const assets = config.headers.find(
      (rule: { source: string }) => rule.source === "/assets/(.*)",
    );
    expect(
      assets?.headers.some(
        (header: { key: string; value: string }) =>
          header.key === "Cache-Control" && header.value.includes("immutable"),
      ),
    ).toBe(true);
  });
});
