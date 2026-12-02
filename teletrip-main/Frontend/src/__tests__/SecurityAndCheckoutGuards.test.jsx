import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axios from "axios";
import { SiteAccessProvider, useSiteAccess } from "../context/SiteAccessContext";
import ComingSoonGate from "../components/gate/ComingSoonGate";
import { CurrencyProvider } from "../context/CurrencyContext";
import { CartProvider, UserProvider, AuthModal } from "../components/CartSystem";
import Checkout from "../Checkout";
import PaymentSuccess from "../components/PaymentSuccess";
import { hotelApi } from "../services/hotelApi";
import { SITE_ACCESS_STORAGE_KEY } from "../utils/apiConfig";
import adminApi from "../services/adminApi";
import transfersApi from "../services/transfersApi";
import { apiClient } from "../services/dashboardApi";
import { emailApi } from "../services/emailApi";
import FeedbackOverlay from "../design-lab/FeedbackOverlay";

vi.mock("../components/Header", () => ({
  default: () => <div data-testid="mock-header">Header</div>,
}));

vi.mock("../components/Footer", () => ({
  default: () => <div data-testid="mock-footer">Footer</div>,
}));

vi.mock("../services/hotelApi", () => ({
  hotelApi: {
    checkRate: vi.fn(),
  },
}));

function GateHost() {
  const { isUnlocked, isLoading } = useSiteAccess();
  if (isLoading) return <div>Loading gate...</div>;
  if (!isUnlocked) return <ComingSoonGate />;
  return <div data-testid="unlocked-app">Unlocked</div>;
}

describe("Security, Preview Gate, Checkout Guards & Payment Verification", () => {
  let axiosPostSpy;

  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();
    axiosPostSpy = vi.spyOn(axios, "post");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe("Preview Gate Security", () => {
    it("removes 1-click bypass button, rejects forged preview_ tokens and hardcoded passcodes offline", async () => {
      vi.stubEnv("DEV", false);
      vi.stubEnv("MODE", "production");

      // Forge an offline preview_ token in localStorage
      localStorage.setItem(
        SITE_ACCESS_STORAGE_KEY,
        "preview_" + btoa(JSON.stringify({ v: 1, p: "telitrip2026", exp: Date.now() + 999999 }))
      );

      vi.stubGlobal(
        "fetch",
        vi.fn((url) => {
          const u = String(url);
          if (u.includes("/api/site-access/status")) {
            return Promise.resolve({
              ok: false,
              status: 401,
              json: () => Promise.resolve({ success: false, unlocked: false, enabled: true }),
            });
          }
          if (u.includes("/api/site-access/verify")) {
            return Promise.resolve({
              ok: false,
              status: 401,
              json: () => Promise.resolve({ success: false, message: "Invalid passcode" }),
            });
          }
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
        })
      );

      render(
        <MemoryRouter>
          <SiteAccessProvider>
            <GateHost />
          </SiteAccessProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/Enter team passcode/i)).toBeInTheDocument();
      });

      // Forged preview_ token must be cleared and gate must stay locked
      expect(screen.queryByTestId("unlocked-app")).not.toBeInTheDocument();
      expect(localStorage.getItem(SITE_ACCESS_STORAGE_KEY)).toBeNull();
      expect(screen.queryByText(/Client & Stakeholder Instant Preview Access/i)).not.toBeInTheDocument();

      // Submitting old hardcoded passcode when server rejects must NOT unlock
      fireEvent.change(screen.getByPlaceholderText(/Enter team passcode/i), {
        target: { value: "telitrip2026" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Enter Live Preview/i }));

      await waitFor(() => {
        expect(screen.getByText(/Invalid passcode/i)).toBeInTheDocument();
      });
      expect(screen.queryByTestId("unlocked-app")).not.toBeInTheDocument();
      expect(localStorage.getItem(SITE_ACCESS_STORAGE_KEY)).toBeNull();
    });

    it("attaches x-site-access-token across all custom axios instances", async () => {
      localStorage.setItem(SITE_ACCESS_STORAGE_KEY, "hmac-signed-token-xyz");

      const runReqInterceptor = async (instance) => {
        const handlers = instance.interceptors.request.handlers;
        let cfg = { headers: {} };
        for (const h of handlers) {
          if (h?.fulfilled) cfg = await h.fulfilled(cfg);
        }
        return cfg.headers["x-site-access-token"];
      };

      expect(await runReqInterceptor(adminApi)).toBe("hmac-signed-token-xyz");
      expect(await runReqInterceptor(transfersApi)).toBe("hmac-signed-token-xyz");
      expect(await runReqInterceptor(apiClient)).toBe("hmac-signed-token-xyz");
      expect(await runReqInterceptor(emailApi)).toBe("hmac-signed-token-xyz");
    });

    it("includes credentials: 'include' on /api/site-access/status and /api/site-access/verify and supports HttpOnly cookie unlock", async () => {
      vi.stubEnv("DEV", false);
      vi.stubEnv("MODE", "production");

      const fetchSpy = vi.fn((url) => {
        const u = String(url);
        if (u.includes("/api/site-access/status")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ success: true, unlocked: false, enabled: true }),
          });
        }
        if (u.includes("/api/site-access/verify")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ success: true }),
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
      });
      vi.stubGlobal("fetch", fetchSpy);

      render(
        <MemoryRouter>
          <SiteAccessProvider>
            <GateHost />
          </SiteAccessProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/Enter team passcode/i)).toBeInTheDocument();
      });

      const statusCall = fetchSpy.mock.calls.find(([u]) => String(u).includes("/api/site-access/status"));
      expect(statusCall).toBeDefined();
      expect(statusCall[1]).toEqual(expect.objectContaining({ credentials: "include" }));

      fireEvent.change(screen.getByPlaceholderText(/Enter team passcode/i), {
        target: { value: "valid-secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Enter Live Preview/i }));

      await waitFor(() => {
        expect(screen.getByTestId("unlocked-app")).toBeInTheDocument();
      });

      const verifyCall = fetchSpy.mock.calls.find(([u]) => String(u).includes("/api/site-access/verify"));
      expect(verifyCall).toBeDefined();
      expect(verifyCall[1]).toEqual(
        expect.objectContaining({
          method: "POST",
          credentials: "include",
        })
      );
    });

    it("attaches Authorization Bearer token and credentials: 'include' on FeedbackOverlay /api/design-lab/feedback POST", async () => {
      localStorage.setItem("adminToken", "admin-bearer-123");
      const fetchSpy = vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, feedbackId: "fb-1" }),
        })
      );
      vi.stubGlobal("fetch", fetchSpy);

      render(<FeedbackOverlay targetName="HotelSearchExperience" />);

      fireEvent.click(screen.getByTitle("Toggle Feedback Drawer"));
      fireEvent.click(screen.getByRole("button", { name: /Submit Feedback to TeleTrip Team/i }));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining("/api/design-lab/feedback"),
          expect.objectContaining({
            method: "POST",
            credentials: "include",
            headers: expect.objectContaining({
              "Content-Type": "application/json",
              Authorization: "Bearer admin-bearer-123",
            }),
          })
        );
      });
    });
  });

  describe("Checkout checkRate Error Blocking & Transfer Pay-on-Site", () => {
    beforeEach(() => {
      localStorage.setItem("token", "user-jwt-123");
      localStorage.setItem(
        "userData",
        JSON.stringify({
          email: "ali@example.com",
          phone: "+923001234567",
          fullname: { firstname: "Ali", lastname: "Raza" },
        })
      );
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
    });

    it("blocks Checkout submission and surfaces error when checkRate fails", async () => {
      localStorage.setItem(
        "cart",
        JSON.stringify([
          {
            type: "hotel",
            id: "h-err-1",
            hotelName: "Expired Rate Hotel",
            roomName: "Deluxe",
            rateKey: "stale-rk",
            pricePkr: 25000,
            totalPrice: 25000,
            currency: "PKR",
            checkIn: "2026-12-01",
            checkOut: "2026-12-02",
          },
        ])
      );

      hotelApi.checkRate.mockRejectedValue(new Error("Rate expired at supplier"));

      render(
        <MemoryRouter initialEntries={["/checkout"]}>
          <CurrencyProvider>
            <UserProvider>
              <CartProvider>
                <Routes>
                  <Route path="/checkout" element={<Checkout />} />
                  <Route path="/home" element={<div>Home</div>} />
                </Routes>
              </CartProvider>
            </UserProvider>
          </CurrencyProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/Rate expired at supplier/i)).toBeInTheDocument();
      });

      const payBtn = screen.getByRole("button", { name: /Pay with HBLPay/i });
      expect(payBtn).toBeDisabled();
      fireEvent.click(payBtn);
      expect(axiosPostSpy).not.toHaveBeenCalled();
    });

    it("sends clean transfer payload on Transfer Pay-on-Site and navigates with bookingType=transfer", async () => {
      localStorage.setItem(
        "cart",
        JSON.stringify([
          {
            type: "transfer",
            id: "tr-1",
            vehicle: "Executive Sedan",
            category: "PRIVATE",
            from: "Dubai Airport",
            to: "Palm Hotel",
            rateKey: "tr-rk-1",
            pricePkr: 15000,
            totalPrice: 15000,
            price: 15000,
            currency: "PKR",
            pickupDate: "2026-12-01",
            pickupTime: "14:00",
            checkIn: "2026-12-01",
            checkOut: "2026-12-01",
            adults: 2,
          },
        ])
      );

      axiosPostSpy.mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            bookingId: "b-tr-1",
            bookingReference: "TR-1001",
            paymentId: "PAY_TR_1",
            orderId: "ORD_TR_1",
            amount: 15000,
          },
        },
      });

      render(
        <MemoryRouter initialEntries={["/checkout"]}>
          <CurrencyProvider>
            <UserProvider>
              <CartProvider>
                <Routes>
                  <Route path="/checkout" element={<Checkout />} />
                  <Route path="/payment-success-onsite" element={<div data-testid="onsite-done">Reserved</div>} />
                  <Route path="/home" element={<div>Home</div>} />
                </Routes>
              </CartProvider>
            </UserProvider>
          </CurrencyProvider>
        </MemoryRouter>
      );

      fireEvent.change(screen.getByPlaceholderText("Residential address"), {
        target: { value: "123 Clifton" },
      });
      fireEvent.change(screen.getByPlaceholderText("City"), {
        target: { value: "Karachi" },
      });

      fireEvent.click(screen.getByText(/Book Now & Pay Later/i));
      const checkboxes = screen.getAllByRole("checkbox");
      fireEvent.click(checkboxes[checkboxes.length - 1]);

      fireEvent.click(screen.getByRole("button", { name: /Confirm Reservation · Pay Later/i }));

      await waitFor(() => {
        expect(axiosPostSpy).toHaveBeenCalledWith(
          expect.stringContaining("/api/payments/pay-on-site"),
          expect.objectContaining({
            bookingType: "transfer",
            currency: "PKR",
            amount: 15000,
            bookingData: expect.objectContaining({
              bookingType: "transfer",
            }),
          }),
          expect.any(Object)
        );
      });

      const [, sentPayload] = axiosPostSpy.mock.calls[0];
      expect(sentPayload.bookingData.hotelbedsBookingRequest).toBeUndefined();
    });

    it("includes fresh rateKey and quoteId per room in bookingData.items for multi-room HBLPay initiation (R-C6)", async () => {
      localStorage.setItem(
        "cart",
        JSON.stringify([
          {
            type: "hotel",
            id: "hotel-1-r1",
            hotelName: "Grand Multi-Room Hotel",
            roomName: "Deluxe King",
            rateKey: "stale-rk-1",
            pricePkr: 20000,
            totalPrice: 20000,
            currency: "PKR",
            checkIn: "2026-12-01",
            checkOut: "2026-12-02",
            adults: 2,
          },
          {
            type: "hotel",
            id: "hotel-1-r2",
            hotelName: "Grand Multi-Room Hotel",
            roomName: "Executive Suite",
            rateKey: "stale-rk-2",
            pricePkr: 30000,
            totalPrice: 30000,
            currency: "PKR",
            checkIn: "2026-12-01",
            checkOut: "2026-12-02",
            adults: 2,
          },
        ])
      );

      hotelApi.checkRate.mockImplementation(async (rk) => {
        if (rk === "stale-rk-1") {
          return {
            success: true,
            quoteId: "quote-room-1",
            data: { hotel: { rooms: [{ rates: [{ rateKey: "fresh-rk-1", pricePkr: 20000 }] }] } },
          };
        }
        return {
          success: true,
          quoteId: "quote-room-2",
          data: { hotel: { rooms: [{ rates: [{ rateKey: "fresh-rk-2", pricePkr: 30000 }] }] } },
        };
      });

      axiosPostSpy.mockImplementation(async (url) => {
        if (String(url).includes("/api/bookings/create")) {
          return { data: { success: true, data: { booking: { _id: "507f1f77bcf86cd799439011" } } } };
        }
        if (String(url).includes("/api/payments/hblpay/initiate")) {
          return {
            data: {
              success: true,
              data: {
                paymentUrl: "https://sandbox.hblpay.example/checkout",
                paymentId: "PAY_MULTI_1",
                sessionId: "sess_multi_1",
              },
            },
          };
        }
        return { data: { success: true } };
      });

      render(
        <MemoryRouter initialEntries={["/checkout"]}>
          <CurrencyProvider>
            <UserProvider>
              <CartProvider>
                <Routes>
                  <Route path="/checkout" element={<Checkout />} />
                  <Route path="/home" element={<div>Home</div>} />
                </Routes>
              </CartProvider>
            </UserProvider>
          </CurrencyProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(hotelApi.checkRate).toHaveBeenCalledWith("stale-rk-1");
        expect(hotelApi.checkRate).toHaveBeenCalledWith("stale-rk-2");
      });

      fireEvent.change(screen.getByPlaceholderText("Residential address"), {
        target: { value: "456 Gulberg" },
      });
      fireEvent.change(screen.getByPlaceholderText("City"), {
        target: { value: "Lahore" },
      });

      const checkboxes = screen.getAllByRole("checkbox");
      fireEvent.click(checkboxes[checkboxes.length - 1]);

      const payBtn = screen.getByRole("button", { name: /Pay with HBLPay/i });
      await waitFor(() => expect(payBtn).not.toBeDisabled());
      fireEvent.click(payBtn);

      await waitFor(() => {
        expect(axiosPostSpy).toHaveBeenCalledWith(
          expect.stringContaining("/api/payments/hblpay/initiate"),
          expect.objectContaining({
            amount: 50000,
            bookingData: expect.objectContaining({
              items: [
                expect.objectContaining({ rateKey: "fresh-rk-1", quoteId: "quote-room-1" }),
                expect.objectContaining({ rateKey: "fresh-rk-2", quoteId: "quote-room-2" }),
              ],
            }),
          }),
          expect.any(Object)
        );
      });
    });
  });

  describe("PaymentSuccess Server Verification & Google OAuth Credential Forwarding", () => {
    it("does not confirm payment or clear cart from URL params alone without backend verification", async () => {
      localStorage.setItem("token", "user-jwt-123");
      localStorage.setItem("cart", JSON.stringify([{ id: "keep-me", pricePkr: 10000 }]));

      vi.stubGlobal(
        "fetch",
        vi.fn((url) => {
          const u = String(url);
          if (u.includes("/currency/rate")) {
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({ success: true, data: { rates: { AED: 75.39, PKR: 1 } } }),
            });
          }
          if (u.includes("/payments/history")) {
            return Promise.resolve({
              ok: true,
              json: () => Promise.resolve({ success: true, data: { payments: [] } }),
            });
          }
          return Promise.resolve({
            ok: false,
            status: 404,
            json: () => Promise.resolve({ success: false, message: "Not found" }),
          });
        })
      );

      render(
        <MemoryRouter initialEntries={["/payment/success?RESPONSE_CODE=0&ORDER_REF_NUMBER=SPOOF_REF"]}>
          <CurrencyProvider>
            <UserProvider>
              <CartProvider>
                <PaymentSuccess />
              </CartProvider>
            </UserProvider>
          </CurrencyProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText(/Payment Verification Pending/i)).toBeInTheDocument();
      });

      expect(screen.queryByText(/Payment Successful!/i)).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem("cart") || "[]")).toHaveLength(1);
    });

    it("forwards raw Google ID token credential to POST /users/google-auth", async () => {
      const fakeHeader = btoa(JSON.stringify({ alg: "RS256" }));
      const fakePayload = btoa(
        JSON.stringify({
          email: "oauth@example.com",
          name: "OAuth User",
          sub: "google-sub-123",
          picture: "https://example.com/p.jpg",
        })
      );
      const fakeJwt = `${fakeHeader}.${fakePayload}.sig`;

      let capturedCallback = null;
      window.google = {
        accounts: {
          id: {
            initialize: ({ callback }) => {
              capturedCallback = callback;
            },
            renderButton: vi.fn(),
          },
        },
      };
      vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client-id");

      axiosPostSpy.mockResolvedValueOnce({
        data: { success: true, token: "app-jwt", user: { email: "oauth@example.com" } },
      });

      render(
        <MemoryRouter>
          <UserProvider>
            <AuthModal isOpen={true} onClose={vi.fn()} />
          </UserProvider>
        </MemoryRouter>
      );

      await waitFor(() => expect(typeof capturedCallback).toBe("function"));

      await capturedCallback({ credential: fakeJwt });

      expect(axiosPostSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\/users\/google-auth$/),
        expect.objectContaining({
          credential: fakeJwt,
          idToken: fakeJwt,
          email: "oauth@example.com",
          googleId: "google-sub-123",
        })
      );
    });
  });
});
