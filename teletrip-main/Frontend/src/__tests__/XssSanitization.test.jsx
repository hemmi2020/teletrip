import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CurrencyProvider } from "../context/CurrencyContext";
import { CartProvider, UserProvider } from "../components/CartSystem";
import ActivityDetails from "../ActivityDetails";
import ActivitySearchResults from "../ActivitySearchResults";
import BookingVoucher from "../components/BookingVoucher";

vi.mock("../components/Header", () => ({
  default: () => <div data-testid="mock-header">Header</div>,
}));

vi.mock("../components/Footer", () => ({
  default: () => <div data-testid="mock-footer">Footer</div>,
}));

vi.mock("../components/HotelSearchForm", () => ({
  default: () => null,
}));

vi.mock("../components/MobileFilters", () => ({
  default: () => null,
}));

vi.mock("../components/SearchLoadingScreen", () => ({
  default: () => null,
}));

const xssSummary =
  '<p>Desert Safari</p><img src="x" onerror="window.__xss=1" /><script>window.__xss=2</script>';
const xssDescription =
  '<svg onload="window.__xss=3"><p>Safe Desc</p></svg><div>Guided Tour</div>';

describe("XSS Sanitization", () => {
  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();
    delete window.__xss;

    vi.stubGlobal(
      "fetch",
      vi.fn((url) => {
        const u = String(url);
        if (u.includes("/currency/rate")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                success: true,
                data: {
                  primaryCurrency: "AED",
                  rates: { AED: 75.39, EUR: 309.84, PKR: 1.0 },
                  commissionPercentage: 0,
                  serviceChargePercentage: 1,
                },
              }),
          });
        }
        if (u.includes("/activities/detail/ACT1")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                success: true,
                data: {
                  code: "ACT1",
                  name: "Safari Tour",
                  summary: xssSummary,
                  description: xssDescription,
                  pricing: { amount: 50, currency: "EUR" },
                  modalities: [],
                },
              }),
          });
        }
        if (u.includes("/activities/search")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                success: true,
                data: {
                  activities: [
                    {
                      code: "ACT1",
                      name: "Safari Tour",
                      summary: xssSummary,
                      description: xssDescription,
                      pricing: { amount: 50, currency: "EUR" },
                      modalities: [
                        {
                          code: "MOD1",
                          name: "Standard",
                          pricing: [{ amount: 50, currency: "EUR", paxType: "ADULT" }],
                        },
                      ],
                    },
                  ],
                },
              }),
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    delete window.__xss;
  });

  it("sanitizes summary and description in ActivityDetails", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/activity/ACT1?from=2026-12-01&to=2026-12-02&adults=2"]}>
        <CurrencyProvider>
          <UserProvider>
            <CartProvider>
              <Routes>
                <Route path="/activity/:activityCode" element={<ActivityDetails />} />
              </Routes>
            </CartProvider>
          </UserProvider>
        </CurrencyProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Desert Safari")).toBeInTheDocument();
      expect(screen.getByText("Guided Tour")).toBeInTheDocument();
    });

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.querySelector("[onload]")).toBeNull();
    expect(window.__xss).toBeUndefined();
  });

  it("sanitizes summary and description in ActivitySearchResults modal", async () => {
    const { container } = render(
      <MemoryRouter
        initialEntries={["/activity-search-results?destination=DXB&from=2026-12-01&to=2026-12-02&adults=2"]}
      >
        <CurrencyProvider>
          <UserProvider>
            <CartProvider>
              <ActivitySearchResults />
            </CartProvider>
          </UserProvider>
        </CurrencyProvider>
      </MemoryRouter>
    );

    await screen.findByText("Safari Tour");
    fireEvent.click(screen.getByRole("button", { name: /View Options/i }));

    await waitFor(() => {
      expect(screen.getByText("Guided Tour")).toBeInTheDocument();
    });

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.querySelector("[onload]")).toBeNull();
  });

  it("escapes bookingReference in BookingVoucher print popup and nulls opener", () => {
    const mockPrintWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      opener: window,
    };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(mockPrintWin);

    render(
      <MemoryRouter>
        <CurrencyProvider>
          <BookingVoucher
            booking={{
              bookingReference: "REF</title><script>alert(1)</script>",
              status: "confirmed",
              hotelBooking: {
                hotelName: "Safe Hotel",
                confirmationNumber: "CONF</title><script>alert(1)</script>",
                rooms: [],
              },
              guestInfo: { primaryGuest: { firstName: "Ali", lastName: "Khan", email: "a@b.com" } },
              pricing: { totalAmount: 30000, currency: "PKR" },
            }}
            onClose={vi.fn()}
          />
        </CurrencyProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /Print \/ Save PDF/i }));

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(mockPrintWin.opener).toBeNull();
    expect(mockPrintWin.document.write).toHaveBeenCalledTimes(1);
    const writtenHtml = mockPrintWin.document.write.mock.calls[0][0];
    expect(writtenHtml).toContain("CONF&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(writtenHtml).not.toContain("<script>alert(1)</script>");
    openSpy.mockRestore();
  });
});
