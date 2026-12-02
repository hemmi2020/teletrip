import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

// Mock react-router-dom
vi.mock("react-router-dom", () => ({
  NavLink: ({ children, to, className, ...props }) => (
    <a href={to} className={typeof className === "function" ? className({ isActive: false }) : className} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/home" }),
}));

// Mock CartSystem context
vi.mock("../CartSystem", () => ({
  UserDataContext: React.createContext({ user: null, setUser: vi.fn() }),
  useCart: () => ({
    getTotalItems: () => 0,
    items: [],
    getTotalPrice: () => 0,
  }),
  SlideOutCart: () => null,
  AuthModal: () => null,
}));

// Mock BottomNavBar, HeaderSearchModal, HotelSearchForm, and framer-motion for fast deterministic import
vi.mock("../BottomNavBar", () => ({
  default: () => null,
}));

vi.mock("../HeaderSearchModal", () => ({
  default: () => null,
}));

vi.mock("../HotelSearchForm", () => ({
  default: () => <div data-testid="mock-hotel-search-form">Search Form</div>,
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

import Header from "../Header";
import Slider from "../Slider";

describe("Animation Tests", () => {
  describe("Header pill bounce animation", () => {
    it("applies header-pill-bounce class on mount", () => {
      render(
        <React.StrictMode>
          <Header />
        </React.StrictMode>
      );

      const pill = screen.getByTestId("header-pill");
      expect(pill).toHaveClass("header-pill-bounce");
    });
  });

  describe("Hero section staggered animations", () => {
    it("applies hero-animate-headline class to the headline", () => {
      render(<Slider />);

      const headline = screen.getByTestId("hero-headline");
      expect(headline).toHaveClass("hero-animate-headline");
    });

    it("applies hero-animate-subtitle class to the subtitle", () => {
      render(<Slider />);

      const subtitle = screen.getByTestId("hero-subtitle");
      expect(subtitle).toHaveClass("hero-animate-subtitle");
    });

    it("applies hero-animate-search class to the search form container", () => {
      render(<Slider />);

      const searchForm = screen.getByTestId("hero-search-form");
      expect(searchForm).toHaveClass("hero-animate-search");
    });

    it("defines correct staggered animation delays (0ms, 150ms, 300ms)", () => {
      render(<Slider />);

      const styleElements = document.querySelectorAll("style");
      const animationStyles = Array.from(styleElements)
        .map((el) => el.textContent)
        .join("");

      expect(animationStyles).toContain(".hero-animate-headline");
      expect(animationStyles).toMatch(
        /\.hero-animate-headline\s*\{[^}]*animation:\s*heroFadeInUp\s+600ms\s+ease-out\s+both/
      );

      expect(animationStyles).toContain(".hero-animate-subtitle");
      expect(animationStyles).toMatch(
        /\.hero-animate-subtitle\s*\{[^}]*animation:\s*heroFadeInUp\s+600ms\s+ease-out\s+150ms\s+both/
      );

      expect(animationStyles).toContain(".hero-animate-search");
      expect(animationStyles).toMatch(
        /\.hero-animate-search\s*\{[^}]*animation:\s*heroFadeInUp\s+600ms\s+ease-out\s+300ms\s+both/
      );
    });
  });
});
