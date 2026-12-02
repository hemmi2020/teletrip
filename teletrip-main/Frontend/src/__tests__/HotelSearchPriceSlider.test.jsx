import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CurrencyProvider } from "../context/CurrencyContext";
import { CartProvider, UserProvider } from "../components/CartSystem";
import HotelSearchResults from "../HotelSearchResults";

vi.mock("../components/Header", () => ({
  default: () => <div data-testid="mock-header">Header</div>,
}));

vi.mock("../components/Footer", () => ({
  default: () => <div data-testid="mock-footer">Footer</div>,
}));

vi.mock("../components/MobileFilters", () => ({
  default: () => null,
}));

vi.mock("../components/SearchLoadingScreen", () => ({
  default: () => <div data-testid="mock-loading">Loading</div>,
}));

vi.mock("../components/hotels/HotelDetailModal", () => ({
  HotelDetailModal: () => null,
}));

const mockHotelsResponse = {
  success: true,
  data: {
    hotels: {
      hotels: [
        {
          code: 101,
          name: "Budget Inn Dubai",
          categoryName: "3 STARS",
          destinationName: "Dubai",
          zoneName: "Deira",
          minRatePkr: 25000,
          minRate: 25000,
          currency: "PKR",
          displayCurrency: "PKR",
          rooms: [
            {
              code: "STD",
              name: "Standard",
              rates: [{ rateKey: "rk-budget", pricePkr: 25000, rateClass: "NOR", boardName: "Room Only" }],
            },
          ],
        },
        {
          code: 102,
          name: "Luxury Palace Dubai",
          categoryName: "5 STARS",
          destinationName: "Dubai",
          zoneName: "Downtown",
          minRatePkr: 60000,
          minRate: 60000,
          currency: "PKR",
          displayCurrency: "PKR",
          rooms: [
            {
              code: "DLX",
              name: "Deluxe",
              rates: [{ rateKey: "rk-luxury", pricePkr: 60000, rateClass: "NOR", boardName: "Breakfast" }],
            },
          ],
        },
      ],
    },
  },
};

describe("HotelSearchResults Price Slider PKR Parity", () => {
  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();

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
                  commissionPercentage: 10,
                  serviceChargePercentage: 1,
                },
              }),
          });
        }
        if (u.includes("/hotels/search")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(mockHotelsResponse),
          });
        }
        if (u.includes("/hotels/content")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ success: true, data: {} }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, data: null }),
        });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("computes PKR price bounds without double-conversion and filters hotels accurately", async () => {
    render(
      <HelmetProvider>
        <MemoryRouter
          initialEntries={[
            "/hotel-search-results?city=Dubai&country=AE&destinationCode=DXB&latitude=25.2048&longitude=55.2708&checkIn=2026-12-01&checkOut=2026-12-03&adults=2",
          ]}
        >
          <CurrencyProvider>
            <UserProvider>
              <CartProvider>
                <HotelSearchResults />
              </CartProvider>
            </UserProvider>
          </CurrencyProvider>
        </MemoryRouter>
      </HelmetProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Budget Inn Dubai")).toBeInTheDocument();
      expect(screen.getByText("Luxury Palace Dubai")).toBeInTheDocument();
    });

    // Bounds must be 25,000 and 60,000 PKR (not 25,000 * 75.39 = 1,884,750)
    const minInput = screen.getByPlaceholderText("25000");
    const maxInput = screen.getByPlaceholderText("60000");
    expect(minInput).toBeInTheDocument();
    expect(maxInput).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("1884750")).not.toBeInTheDocument();

    // Filter max price to 40,000 PKR
    fireEvent.change(maxInput, { target: { value: "40000" } });

    await waitFor(() => {
      expect(screen.getByText("Budget Inn Dubai")).toBeInTheDocument();
      expect(screen.queryByText("Luxury Palace Dubai")).not.toBeInTheDocument();
    });
  });
});
