import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";

// Mock supabase
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
    },
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
        order: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }),
    }),
    channel: vi.fn().mockReturnValue({
      on: vi.fn().mockReturnValue({ subscribe: vi.fn() }),
    }),
    removeChannel: vi.fn(),
    functions: {
      invoke: vi.fn().mockResolvedValue({ data: null, error: null }),
    },
  },
}));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const TestWrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>{children}</TooltipProvider>
  </QueryClientProvider>
);

describe("App Routing", () => {
  it("renders homepage at /", async () => {
    const Index = (await import("@/pages/Index")).default;
    render(
      <TestWrapper>
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="/" element={<Index />} />
          </Routes>
        </MemoryRouter>
      </TestWrapper>
    );
    expect(screen.getByText(/Pay Bill/i)).toBeInTheDocument();
  });

  it("renders privacy policy page", async () => {
    const PrivacyPolicy = (await import("@/pages/PrivacyPolicy")).default;
    render(
      <TestWrapper>
        <MemoryRouter initialEntries={["/privacy-policy"]}>
          <Routes>
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          </Routes>
        </MemoryRouter>
      </TestWrapper>
    );
    expect(screen.getByRole("heading", { level: 1, name: /Privacy/i })).toBeInTheDocument();
  });

  it("renders 404 page for unknown routes", async () => {
    const NotFound = (await import("@/pages/NotFound")).default;
    render(
      <TestWrapper>
        <MemoryRouter initialEntries={["/unknown-page"]}>
          <Routes>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </MemoryRouter>
      </TestWrapper>
    );
    expect(screen.getByText(/404/i)).toBeInTheDocument();
  });
});
