import React, { useEffect } from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CurrencyProvider, useCurrency } from "../context/CurrencyContext";
import { CartProvider, UserProvider, useCart, SlideOutCart } from "../components/CartSystem";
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

const mockRatesPayload = {
  success: true,
  data: {
    primaryCurrency: "AED",
    rates: { AED: 75.39, EUR: 309.84, USD: 276.69, GBP: 370.9, PKR: 1.0 },
    commissionPercentage: 10,
    serviceChargePercentage: 1,
  },
};

function Harness({ onReady }) {
  const currency = useCurrency();
  const cart = useCart();
  useEffect(() => {
    onReady({ currency, cart });
  });
  return null;
}

describe("Cart & Checkout PKR Parity", () => {
  let fetchMock;

  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();
    localStorage.setItem("token", "test-jwt");
    localStorage.setItem(
      "userData",
      JSON.stringify({ email: "guest@example.com", fullname: { firstname: "Ali", lastname: "Khan" } })
    );

    fetchMock = vi.fn((url) => {
      if (String(url).includes("/currency/rate")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockRatesPayload),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
    });
    vi.stubGlobal("fetch", fetchMock);

    hotelApi.checkRate.mockResolvedValue({
      success: true,
      quoteId: "quote-123",
      data: {
        hotel: {
          rooms: [
            {
              rates: [
                {
                  rateKey: "fresh-rk-1",
                  pricePkr: 35000,
                  baseFarePkr: 27300,
                  taxesAndFeesPkr: 7700,
                },
              ],
            },
          ],
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("does not apply commission or service charge when converting PKR to PKR", async () => {
    let latest;
    render(
      <MemoryRouter>
        <CurrencyProvider>
          <UserProvider>
            <CartProvider>
              <Harness onReady={(ctx) => { latest = ctx; }} />
            </CartProvider>
          </UserProvider>
        </CurrencyProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(latest.currency.loading).toBe(false));
    expect(latest.currency.convert(10000, "PKR")).toBe(10000);
    expect(latest.currency.convert(35000.5, "PKR")).toBe(35000.5);
  });

  it("normalizes Hotel (PKR), Transfer (EUR), and Activity (AED) into exact PKR totals in Cart", async () => {
    let latest;
    render(
      <MemoryRouter>
        <CurrencyProvider>
          <UserProvider>
            <CartProvider>
              <Harness onReady={(ctx) => { latest = ctx; }} />
              <SlideOutCart isOpen={true} onClose={vi.fn()} onProceedToCheckout={vi.fn()} />
            </CartProvider>
          </UserProvider>
        </CurrencyProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(latest.currency.loading).toBe(false));

    const expectedTransferPkr = Math.round(latest.currency.convert(50, "EUR") * 100) / 100;
    const expectedActivityPkr = Math.round(latest.currency.convert(200, "AED") * 100) / 100;

    expect(expectedTransferPkr).toBeGreaterThan(15000);
    expect(expectedActivityPkr).toBeGreaterThan(15000);

    act(() => {
      latest.cart.addToCart({
        type: "hotel",
        id: "hotel-1",
        hotelName: "Test Hotel",
        rateKey: "rk-1",
        pricePkr: 35000,
        totalPrice: 35000,
        price: 35000,
        currency: "PKR",
        checkIn: "2026-12-01",
        checkOut: "2026-12-02",
      });
      latest.cart.addToCart({
        type: "transfer",
        id: "transfer-1",
        vehicle: "Sedan",
        from: "DXB",
        to: "Hotel",
        price: 50,
        totalPrice: 50,
        currency: "EUR",
        checkIn: "2026-12-01",
        checkOut: "2026-12-01",
      });
      latest.cart.addToCart({
        type: "activity",
        id: "act-1",
        name: "Desert Safari",
        price: 200,
        totalPrice: 200,
        currency: "AED",
        checkIn: "2026-12-01",
        checkOut: "2026-12-01",
      });
    });

    await waitFor(() => {
      expect(latest.cart.items).toHaveLength(3);
    });

    const expectedSum = 35000 + expectedTransferPkr + expectedActivityPkr;
    expect(latest.cart.getTotalPrice()).toBeCloseTo(expectedSum, 1);

    // SlideOutCart must display converted PKR (not raw PKR 50 or PKR 200)
    expect(screen.getByText(`PKR ${Math.round(expectedTransferPkr).toLocaleString()}`)).toBeInTheDocument();
    expect(screen.getByText(`PKR ${Math.round(expectedActivityPkr).toLocaleString()}`)).toBeInTheDocument();
    expect(screen.getByText(`PKR ${Math.round(expectedSum).toLocaleString()}`)).toBeInTheDocument();
  });

  it("renders real fare breakdown in Checkout without double conversion or PKR 0.00 taxes", async () => {
    const cartSeed = [
      {
        type: "hotel",
        id: "hotel-1-std-rk-1",
        hotelName: "Palm Grand",
        roomName: "Deluxe King",
        rateKey: "rk-1",
        pricePkr: 35000,
        totalPrice: 35000,
        price: 35000,
        baseFarePkr: 27300,
        taxesAndFeesPkr: 7700,
        currency: "PKR",
        checkIn: "2026-12-01",
        checkOut: "2026-12-02",
        nights: 1,
        adults: 2,
      },
    ];
    localStorage.setItem("cart", JSON.stringify(cartSeed));

    render(
      <MemoryRouter initialEntries={["/checkout"]}>
        <CurrencyProvider>
          <UserProvider>
            <CartProvider>
              <Routes>
                <Route path="/checkout" element={<Checkout />} />
                <Route path="/home" element={<div>Home Page</div>} />
              </Routes>
            </CartProvider>
          </UserProvider>
        </CurrencyProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(hotelApi.checkRate).toHaveBeenCalledWith("rk-1");
    });

    await waitFor(() => {
      expect(screen.getByText("PKR 27,300")).toBeInTheDocument();
      expect(screen.getByText("PKR 7,700")).toBeInTheDocument();
      expect(screen.getByText("PKR 35,000")).toBeInTheDocument();
    });

    expect(screen.queryByText(/PKR 0\.00/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Official wholesale certified net rates/i)).not.toBeInTheDocument();

    const convertCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes("/currency/convert"));
    expect(convertCalls).toHaveLength(0);
  });
});
