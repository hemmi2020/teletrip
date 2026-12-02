import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Home from "../Home";

vi.mock("../components/Header", () => ({
  default: () => <div data-testid="mock-header">Header</div>,
}));

vi.mock("../components/Footer", () => ({
  default: () => <div data-testid="mock-footer">Footer</div>,
}));

vi.mock("../components/HeroSection", () => ({
  default: () => <div data-testid="mock-hero-section">HeroSection</div>,
}));

vi.mock("../components/WhyTeliTripSlider", () => ({
  default: () => <div data-testid="mock-why-telitrip">WhyTeliTripSlider</div>,
}));

vi.mock("../components/Slider", () => ({
  default: () => <div data-testid="mock-slider">Slider</div>,
}));

vi.mock("framer-motion", () => {
  const MOTION_PROPS = new Set([
    "initial",
    "whileInView",
    "whileHover",
    "whileTap",
    "viewport",
    "transition",
    "animate",
    "exit",
    "layout",
    "layoutId",
    "variants",
  ]);
  const motion = new Proxy(
    {},
    {
      get: (_target, tag) => {
        const MotionTag = ({ children, ...props }) => {
          const domProps = {};
          for (const [k, v] of Object.entries(props)) {
            if (!MOTION_PROPS.has(k)) domProps[k] = v;
          }
          return React.createElement(String(tag), domProps, children);
        };
        return MotionTag;
      },
    }
  );
  return {
    motion,
    AnimatePresence: ({ children }) => <>{children}</>,
  };
});

const mockDestinations = [
  { _id: "dest-1", name: "Paris", country: "France", image: "https://example.com/paris.jpg", tag: "Popular" },
  { _id: "dest-2", name: "Bali", country: "Indonesia", image: "https://example.com/bali.jpg", tag: "Trending" },
  { _id: "dest-3", name: "New York", country: "USA", image: "https://example.com/ny.jpg", tag: "Top Rated" },
  { _id: "dest-4", name: "Dubai", country: "UAE", image: "https://example.com/dubai.jpg", tag: "Luxury" },
  { _id: "dest-5", name: "Tokyo", country: "Japan", image: "https://example.com/tokyo.jpg", tag: "Culture" },
];

function renderHome() {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </HelmetProvider>
  );
}

describe("Home page", () => {
  let fetchMock;

  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
    fetchMock = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: mockDestinations }),
      })
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders Popular destinations section with destination cards", async () => {
    renderHome();

    expect(screen.getByText(/Popular destinations/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("Dubai")).toBeInTheDocument();
      expect(screen.getByText("Paris")).toBeInTheDocument();
      expect(screen.getByText("1,420+ hotels")).toBeInTheDocument();
    });
  });

  it("dispatches selectHeroDestination when a destination card is clicked", async () => {
    const dispatchSpy = vi.spyOn(window, "dispatchEvent");
    renderHome();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const dubaiHeading = await screen.findByText("Dubai");
    const dubaiCard = dubaiHeading.closest('[class*="cursor-pointer"]') || dubaiHeading;
    fireEvent.click(dubaiCard);

    const matchingCall = dispatchSpy.mock.calls.find(
      ([evt]) => evt?.type === "selectHeroDestination"
    );
    expect(matchingCall).toBeTruthy();
    expect(matchingCall[0].detail.destination).toEqual(expect.objectContaining({ name: "Dubai" }));
    dispatchSpy.mockRestore();
  });

  it("renders WhyTeliTripSlider and HeroSection", async () => {
    renderHome();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    expect(screen.getByTestId("mock-hero-section")).toBeInTheDocument();
    expect(screen.getByTestId("mock-why-telitrip")).toBeInTheDocument();
  });

  it("fetches destinations from the API", async () => {
    renderHome();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/destinations")
      );
    });
  });

  it("renders Carousel components for mobile and desktop testimonials", async () => {
    renderHome();

    await waitFor(() => {
      const carousels = screen.getAllByTestId("carousel-container");
      expect(carousels.length).toBe(2);
    });
  });
});
