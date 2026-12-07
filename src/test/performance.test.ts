// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("Performance Checks", () => {
  const html = readFileSync(resolve("index.html"), "utf-8");
  const css = readFileSync(resolve("src/index.css"), "utf-8");

  it("fonts use system fonts for zero render-blocking", () => {
    expect(css).toContain("system-ui");
  });

  it("has dns-prefetch for Supabase", () => {
    expect(html).toContain('rel="dns-prefetch"');
    expect(html).toContain("supabase.co");
  });

  it("has dns-prefetch for Paystack", () => {
    expect(html).toContain('rel="dns-prefetch"');
    expect(html).toContain("js.paystack.co");
  });

  it("has inline critical styles for instant FCP", () => {
    expect(html).toContain("<style>");
    expect(html).toContain("#root");
  });

  it("has reduced motion media query", () => {
    expect(css).toContain("prefers-reduced-motion");
  });

  it("has content-visibility optimization", () => {
    expect(css).toContain("content-visibility");
  });

  it("has touch-action manipulation for tap speed", () => {
    expect(css).toContain("touch-action: manipulation");
  });

  it("uses lazy loading via code splitting", () => {
    const appTsx = readFileSync(resolve("src/App.tsx"), "utf-8");
    expect(appTsx).toContain("lazy(");
    // Should have multiple lazy imports
    const lazyCount = (appTsx.match(/lazy\(/g) || []).length;
    expect(lazyCount).toBeGreaterThan(5);
  });

  it("Index page is eagerly loaded (not lazy) for fast FCP", () => {
    const appTsx = readFileSync(resolve("src/App.tsx"), "utf-8");
    expect(appTsx).toContain('import Index from');
  });

  it("has immutable cache headers for assets", () => {
    const headers = readFileSync(resolve("public/_headers"), "utf-8");
    expect(headers).toContain("immutable");
    expect(headers).toContain("max-age=31536000");
  });
});
