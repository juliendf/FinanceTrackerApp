// @vitest-environment jsdom
/**
 * The pre-paint theme script in `index.html`.
 *
 * It duplicates `src/lib/theme.ts` on purpose: it has to run before React, so it
 * cannot import anything. Nothing else exercises it, and a theme that is wrong
 * only on a cold start is exactly what the tests would miss. This runs the real
 * `<script>` from the real file against jsdom, so the two copies cannot drift
 * silently.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const html = readFileSync(resolve(root, "index.html"), "utf8");

const inline = /<script>\n([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
if (!inline) throw new Error("no inline script in index.html");

/** The static attributes on `<html>`, i.e. what the browser has before the script. */
const staticHtmlAttributes = Object.fromEntries(
  [...(/<html([^>]*)>/.exec(html)?.[1] ?? "").matchAll(/(data-[\w-]+)="([^"]*)"/g)].map((m) => [
    m[1],
    m[2],
  ]),
);

/** Everything in `<head>` before the script: the metatags it may update. */
const headMarkup = [...html.matchAll(/<meta\s[^>]*\/>/g)].map((m) => m[0]).join("");

function stubMatchMedia(osDark: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: /prefers-color-scheme:\s*dark/.test(query) ? osDark : !osDark,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

/** Put the document back where the browser leaves it, then run the script. */
function boot(options: { osDark?: boolean; stored?: string } = {}) {
  const element = document.documentElement;
  element.removeAttribute("style");
  for (const [name, value] of Object.entries(staticHtmlAttributes)) element.setAttribute(name, value);
  document.head.innerHTML = headMarkup;
  document.body.innerHTML = "";

  localStorage.clear();
  if (options.stored) localStorage.setItem("theme", options.stored);

  delete (window as Window & { __themePreference?: string }).__themePreference;
  delete (window as Window & { __themeResolved?: string }).__themeResolved;
  stubMatchMedia(options.osDark ?? false);

  new Function(inline)();

  return {
    theme: element.getAttribute("data-theme"),
    bsTheme: element.getAttribute("data-bs-theme"),
    style: element.getAttribute("style") ?? "",
    themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    preference: (window as Window & { __themePreference?: string }).__themePreference,
    resolved: (window as Window & { __themeResolved?: string }).__themeResolved,
  };
}

describe("index.html theme script", () => {
  it("starts from the shipped markup, so a stale attribute cannot hide a bug", () => {
    expect(staticHtmlAttributes).toEqual({ "data-theme": "light", "data-bs-theme": "light" });
    expect(headMarkup).toContain('<meta name="theme-color" content="#ffffff" />');
  });

  it("follows the system when nothing is stored and the system is dark", () => {
    expect(boot({ osDark: true })).toEqual({
      theme: "dark",
      bsTheme: "dark",
      style: expect.stringContaining("color-scheme"),
      themeColor: "#0b0e12",
      preference: "auto",
      resolved: "dark",
    });
  });

  it("follows the system when nothing is stored and the system is light", () => {
    const state = boot({ osDark: false });
    expect(state.theme).toBe("light");
    expect(state.themeColor).toBe("#ffffff");
    expect(state.preference).toBe("auto");
  });

  it("keeps a stored light preference on a dark system", () => {
    const state = boot({ osDark: true, stored: "light" });
    expect(state.theme).toBe("light");
    expect(state.bsTheme).toBe("light");
    expect(state.themeColor).toBe("#ffffff");
    expect(state.preference).toBe("light");
  });

  it("keeps a stored dark preference on a light system", () => {
    const state = boot({ osDark: false, stored: "dark" });
    expect(state.theme).toBe("dark");
    expect(state.themeColor).toBe("#0b0e12");
    expect(state.preference).toBe("dark");
  });

  it("resolves a stored auto like an absent one", () => {
    expect(boot({ osDark: true, stored: "auto" })).toMatchObject({ theme: "dark", preference: "auto" });
    expect(boot({ osDark: false, stored: "auto" })).toMatchObject({ theme: "light", preference: "auto" });
  });

  it("ignores a stored value that is not a preference", () => {
    expect(boot({ osDark: true, stored: "blue" })).toMatchObject({
      theme: "dark",
      preference: "auto",
      themeColor: "#0b0e12",
    });
  });

  describe("when localStorage throws (private mode)", () => {
    beforeEach(() => {
      stubMatchMedia(true);
    });

    it("still resolves the system theme instead of aborting", () => {
      const element = document.documentElement;
      element.removeAttribute("style");
      for (const [name, value] of Object.entries(staticHtmlAttributes)) element.setAttribute(name, value);
      document.head.innerHTML = headMarkup;
      delete (window as Window & { __themePreference?: string }).__themePreference;

      const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("denied", "SecurityError");
        },
      });
      try {
        new Function(inline)();
      } finally {
        if (descriptor) Object.defineProperty(window, "localStorage", descriptor);
      }

      expect(element.getAttribute("data-theme")).toBe("dark");
      expect((window as Window & { __themePreference?: string }).__themePreference).toBe("auto");
    });
  });
});
