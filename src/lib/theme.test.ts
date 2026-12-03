// @vitest-environment jsdom
/**
 * The React-side theme module.
 *
 * `index.html` paints before this module exists (`theme.boot.test.ts` covers
 * that); here the contract is what happens afterwards: which preference is
 * reported, what "currently on screen" means, and that a change reaches all
 * three DOM attributes plus the `theme-color` hint.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { applyTheme, currentTheme, nextPreference, readPreference, resolveTheme } from "./theme";

type ThemedWindow = Window & { __themePreference?: string; __themeResolved?: string };

function resetDocument(dataTheme?: "light" | "dark") {
  const element = document.documentElement;
  element.removeAttribute("style");
  if (dataTheme) element.setAttribute("data-theme", dataTheme);
  else element.removeAttribute("data-theme");
  element.removeAttribute("data-bs-theme");
  document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
  localStorage.clear();
  delete (window as ThemedWindow).__themePreference;
  delete (window as ThemedWindow).__themeResolved;
}

describe("nextPreference", () => {
  it("cycles light, dark, auto and back", () => {
    expect(nextPreference("light")).toBe("dark");
    expect(nextPreference("dark")).toBe("auto");
    expect(nextPreference("auto")).toBe("light");
  });
});

describe("resolveTheme", () => {
  it("passes a fixed preference through and treats auto as the system", () => {
    expect(resolveTheme("light")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
    // jsdom has no matchMedia; `systemTheme` reads that as a light system.
    expect(resolveTheme("auto")).toBe("light");
  });
});

describe("readPreference", () => {
  beforeEach(() => resetDocument());

  it("prefers the value the inline script recorded", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    (window as ThemedWindow).__themePreference = "auto";
    expect(readPreference()).toBe("auto");
  });

  it("falls back to what is painted when the script did not run", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    expect(readPreference()).toBe("dark");
  });

  it("falls back to auto when there is nothing at all", () => {
    expect(readPreference()).toBe("auto");
  });
});

describe("currentTheme", () => {
  beforeEach(() => resetDocument());

  it("reports the painted attribute", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    expect(currentTheme()).toBe("dark");
  });

  it("resolves the preference when no attribute was painted", () => {
    expect(currentTheme()).toBe("light");
    (window as ThemedWindow).__themePreference = "dark";
    expect(currentTheme()).toBe("dark");
  });

  it("never disagrees with readPreference about the same document", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    expect(currentTheme()).toBe(resolveTheme(readPreference()));
  });
});

describe("applyTheme", () => {
  beforeEach(() => resetDocument());

  it("updates all three attributes, the meta hint and localStorage", () => {
    const seen: string[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail.theme);
    document.addEventListener("themechange", listener);

    try {
      expect(applyTheme("dark")).toBe("dark");
    } finally {
      document.removeEventListener("themechange", listener);
    }

    const element = document.documentElement;
    expect(element.getAttribute("data-theme")).toBe("dark");
    expect(element.getAttribute("data-bs-theme")).toBe("dark");
    expect(element.getAttribute("style")).toContain("color-scheme: dark");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#0b0e12");
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(seen).toEqual(["dark"]);
  });

  it("switches the meta hint back for light", () => {
    applyTheme("dark");
    applyTheme("light");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#ffffff");
  });
});
