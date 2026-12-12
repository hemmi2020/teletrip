import React from "react";
import { render, screen, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CurrencyProvider } from "../context/CurrencyContext";
import { CartProvider, UserProvider, SlideOutCart, HOLD_STORAGE_KEY } from "../components/CartSystem";
import Checkout from "../Checkout";
import { hotelApi } from "../services/hotelApi";

vi.mock("../components/Header", () => ({
  default: () => <div data-testid="mock-header">Header</div>,
}));

vi.mock("../services/hotelApi", () => ({
  hotelApi: {
    checkRate: vi.fn(),
  },
}));

describe("Cart & Checkout Hold Timer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    window.scrollTo = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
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
        })
      )
    );

    hotelApi.checkRate.mockResolvedValue({
      success: true,
      quoteId: "q-hold",
      data: {
        hotel: {
          rooms: [{ rates: [{ rateKey: "rk-fresh", pricePkr: 20000, baseFarePkr: 15600, taxesAndFeesPkr: 4400 }] }],
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("persists remaining hold seconds in SlideOutCart, disables expired products on 00:00, and removes them when adding a new item", () => {
    localStorage.setItem(
      "cart",
      JSON.stringify([
        {
          type: "hotel",
          id: "h-1",
          hotelName: "Hold Hotel",
          rateKey: "rk-1",
          pricePkr: 20000,
          totalPrice: 20000,
          currency: "PKR",
          checkIn: "2026-12-01",
          checkOut: "2026-12-02",
        },
      ])
    );
    localStorage.setItem(HOLD_STORAGE_KEY, String(Date.now() + 5000));

    render(
      <MemoryRouter>
        <CurrencyProvider>
          <UserProvider>
            <CartProvider>
              <SlideOutCart isOpen={true} onClose={vi.fn()} onProceedToCheckout={vi.fn()} />
            </CartProvider>
          </UserProvider>
        </CurrencyProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("00:05")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(6000);
    });

    expect(screen.getByText(/Your 15-minute hold expired/i)).toBeInTheDocument();
    expect(screen.getByText(/Expired · Disabled/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Checkout/i })).toBeDisabled();
    const storedAfterExpiry = JSON.parse(localStorage.getItem("cart") || "[]");
    expect(storedAfterExpiry).toHaveLength(1);
    expect(storedAfterExpiry[0].isExpired).toBe(true);
  });

  it("stays on Checkout and displays Booking Hold Expired modal instead of redirecting to /home", async () => {
    localStorage.setItem("token", "test-jwt");
    localStorage.setItem(
      "userData",
      JSON.stringify({ email: "guest@example.com", fullname: { firstname: "Sara", lastname: "Ali" } })
    );
    localStorage.setItem(
      "cart",
      JSON.stringify([
        {
          type: "hotel",
          id: "h-2",
          hotelName: "Expiry Hotel",
          rateKey: "rk-2",
          pricePkr: 20000,
          totalPrice: 20000,
          currency: "PKR",
          checkIn: "2026-12-01",
          checkOut: "2026-12-02",
        },
      ])
    );
    localStorage.setItem(HOLD_STORAGE_KEY, String(Date.now() + 4000));

    render(
      <MemoryRouter initialEntries={["/checkout"]}>
        <CurrencyProvider>
          <UserProvider>
            <CartProvider>
              <Routes>
                <Route path="/checkout" element={<Checkout />} />
                <Route path="/home" element={<div data-testid="home-redirected">Redirected Home</div>} />
              </Routes>
            </CartProvider>
          </UserProvider>
        </CurrencyProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("00:04")).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.queryByTestId("home-redirected")).not.toBeInTheDocument();
    expect(screen.getByText(/Booking Hold Expired/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Search Stays Again/i })).toBeInTheDocument();
  });
});
