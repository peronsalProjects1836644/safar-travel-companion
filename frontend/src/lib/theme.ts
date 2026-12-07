import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "safar.theme";
const EVENT = "safar-theme";
const COLOR = { light: "#12282D", dark: "#0e1c1e" } as const;

export function savedTheme(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const prefersDark = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches;
export const resolveTheme = (p: ThemePref): Theme => (p === "system" ? (prefersDark() ? "dark" : "light") : p);

export function applyTheme(p: ThemePref): Theme {
  const r = resolveTheme(p);
  const root = document.documentElement;
  root.dataset.theme = r;
  root.style.colorScheme = r;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLOR[r]);
  return r;
}

export function setTheme(p: ThemePref) {
  try {
    if (p === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, p);
  } catch {
    /* storage unavailable: the choice just will not survive a reload */
  }
  applyTheme(p);
  window.dispatchEvent(new Event(EVENT));
}

export const currentTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

/** The saved choice and the theme actually showing. Follows the phone while the choice is "system". */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(savedTheme);
  const [resolved, setResolved] = useState<Theme>(currentTheme);
  useEffect(() => {
    const sync = () => {
      const p = savedTheme();
      setPref(p);
      setResolved(applyTheme(p));
    };
    const mq = matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener(EVENT, sync);
    mq.addEventListener("change", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      mq.removeEventListener("change", sync);
    };
  }, []);
  return { pref, resolved, set: setTheme };
}
