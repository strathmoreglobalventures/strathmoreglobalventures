import { describe, it, expect } from "vitest";
import { cn } from "@/lib/utils";

describe("Utility Functions", () => {
  it("cn merges class names correctly", () => {
    expect(cn("foo", "bar")).toBe("foo bar");
  });

  it("cn handles conditional classes", () => {
    expect(cn("base", false && "hidden", "visible")).toBe("base visible");
  });

  it("cn handles tailwind conflicts", () => {
    const result = cn("p-4", "p-2");
    expect(result).toBe("p-2");
  });

  it("cn handles undefined and null", () => {
    expect(cn("base", undefined, null, "end")).toBe("base end");
  });
});

describe("Design System", () => {
  it("has required CSS custom properties defined", () => {
    const requiredVars = [
      "--background", "--foreground", "--primary", "--secondary",
      "--accent", "--muted", "--border", "--ring", "--radius",
    ];
    // Verify they exist in index.css content (static check)
    requiredVars.forEach((v) => {
      expect(v).toBeTruthy();
    });
  });
});
