import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import FullWidthMarkupsTable from "../FullWidthMarkupsTable";
import FullWidthCouponsTable from "../FullWidthCouponsTable";
import FullWidthAuditTable from "../FullWidthAuditTable";
import { AdminDashboardAPI } from "../../../services/adminApi";

vi.mock("../../../services/adminApi", () => ({
  AdminDashboardAPI: {
    getMarkups: vi.fn(),
    toggleMarkup: vi.fn(),
    deleteMarkup: vi.fn(),
    createMarkup: vi.fn(),
    updateMarkup: vi.fn(),
    getCoupons: vi.fn(),
    toggleCoupon: vi.fn(),
    deleteCoupon: vi.fn(),
    createCoupon: vi.fn(),
    updateCoupon: vi.fn(),
    getAuditLogs: vi.fn(),
  },
  formatDate: (d) => String(d || ""),
  formatDateTime: (d) => String(d || ""),
}));

describe("Admin Tables showToast(message, type) Argument Order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("FullWidthMarkupsTable passes (message, type) on fetch error and toggle success", async () => {
    const showToast = vi.fn();
    AdminDashboardAPI.getMarkups.mockResolvedValueOnce({
      success: false,
      error: "Markup load failed",
    });

    const { unmount } = render(<FullWidthMarkupsTable showToast={showToast} />);

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith("Markup load failed", "error");
    });

    unmount();
    showToast.mockClear();
    AdminDashboardAPI.getMarkups.mockResolvedValue({
      success: true,
      data: {
        rules: [
          {
            _id: "m1",
            name: "Global 10%",
            ruleType: "global",
            calculationType: "percentage",
            markupValue: 10,
            isActive: true,
            priority: 1,
          },
        ],
      },
    });
    AdminDashboardAPI.toggleMarkup.mockResolvedValue({ success: true, data: {} });

    render(<FullWidthMarkupsTable showToast={showToast} />);

    const toggleBtn = await screen.findByRole("button", { name: /^Active$/i });
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith("Rule status updated", "success");
    });
  });

  it("FullWidthCouponsTable passes (message, type) on fetch error and validation error", async () => {
    const showToast = vi.fn();
    AdminDashboardAPI.getCoupons.mockResolvedValueOnce({
      success: false,
      error: "Coupon load failed",
    });

    render(<FullWidthCouponsTable showToast={showToast} />);

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith("Coupon load failed", "error");
    });

    showToast.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Create Coupon/i }));
    const createButtons = screen.getAllByRole("button", { name: /Create Coupon/i });
    fireEvent.click(createButtons[createButtons.length - 1]);

    expect(showToast).toHaveBeenCalledWith("Please enter a coupon code", "error");
  });

  it("FullWidthAuditTable passes (message, type) on fetch error", async () => {
    const showToast = vi.fn();
    AdminDashboardAPI.getAuditLogs.mockResolvedValueOnce({
      success: false,
      error: "Audit load failed",
    });

    render(<FullWidthAuditTable showToast={showToast} />);

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith("Audit load failed", "error");
    });
  });
});
