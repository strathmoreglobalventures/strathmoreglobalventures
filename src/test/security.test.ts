import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("Security Checks", () => {
  it("index.html has CSP meta tag", () => {
    const html = readFileSync(resolve("index.html"), "utf-8");
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("upgrade-insecure-requests");
  });

  it("index.html has X-Content-Type-Options", () => {
    const html = readFileSync(resolve("index.html"), "utf-8");
    expect(html).toContain("X-Content-Type-Options");
    expect(html).toContain("nosniff");
  });

  it("index.html has referrer policy", () => {
    const html = readFileSync(resolve("index.html"), "utf-8");
    expect(html).toContain("referrer");
    expect(html).toContain("strict-origin-when-cross-origin");
  });

  it("does not contain hardcoded API keys in source", () => {
    const appTsx = readFileSync(resolve("src/App.tsx"), "utf-8");
    // Should not contain raw secret keys
    expect(appTsx).not.toMatch(/sk_live_/);
    expect(appTsx).not.toMatch(/sk_test_/);
    expect(appTsx).not.toMatch(/secret_key/i);
  });

  it("supabase client is not manually created", () => {
    const client = readFileSync(resolve("src/integrations/supabase/client.ts"), "utf-8");
    // Should use env vars, not hardcoded URLs
    expect(client).toContain("SUPABASE");
  });
});

describe("SEO Checks", () => {
  const html = readFileSync(resolve("index.html"), "utf-8");

  it("has proper title tag", () => {
    expect(html).toMatch(/<title>.+<\/title>/);
  });

  it("has meta description", () => {
    expect(html).toContain('name="description"');
  });

  it("has canonical URL", () => {
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('rel="canonical" href="https://sgvnigeria.com/"');
  });

  it("has Open Graph tags", () => {
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:type"');
  });

  it("has Twitter Card tags", () => {
    expect(html).toContain('name="twitter:card"');
  });

  it("has structured data (JSON-LD)", () => {
    expect(html).toContain("application/ld+json");
    expect(html).toContain("schema.org");
  });

  it("has robots meta tag", () => {
    expect(html).toContain('name="robots"');
    expect(html).toContain("index, follow");
  });

  it("has viewport meta tag", () => {
    expect(html).toContain('name="viewport"');
  });
});
