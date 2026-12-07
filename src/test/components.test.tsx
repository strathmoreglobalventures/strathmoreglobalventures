import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// Mock supabase
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    }),
    functions: {
      invoke: vi.fn().mockResolvedValue({ data: null, error: null }),
    },
  },
}));

describe("UI Components", () => {
  it("renders PageLoader", async () => {
    const PageLoader = (await import("@/components/PageLoader")).default;
    const { container } = render(<PageLoader />);
    expect(container.firstChild).toBeTruthy();
  });

  it("renders ThemeToggle", async () => {
    const ThemeToggle = (await import("@/components/ThemeToggle")).default;
    const { container } = render(<ThemeToggle />);
    expect(container.querySelector("button")).toBeTruthy();
  });

  it("renders Seo component with correct title", async () => {
    const Seo = (await import("@/components/Seo")).default;
    render(<Seo title="Test Page" description="Test desc" />);
    expect(document.title).toContain("Test Page");
  });

  it("renders NavLink correctly", async () => {
    const { NavLink } = await import("@/components/NavLink");
    render(
      <MemoryRouter>
        <NavLink to="/test">Test Link</NavLink>
      </MemoryRouter>
    );
    expect(screen.getByText("Test Link")).toBeInTheDocument();
  });
});
