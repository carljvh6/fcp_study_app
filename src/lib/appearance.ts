"use client";

import { useSyncExternalStore } from "react";

/**
 * Appearance settings for this device (localStorage, like the offline settings): light or dark
 * mode, the text size, and how Ward Management arranges the wards. The first two are applied to <html> before the page paints by APPEARANCE_SCRIPT
 * (in the root layout), so a reload never flashes the wrong theme or size.
 *
 *   theme:    "system" follows the phone or computer's own setting.
 *   fontSize: scales the root font size, and with it everything sized in rem (text, spacing).
 *   wards:    "auto" puts the wards under each other on a narrow screen and side by side on a wider one.
 */
export type Theme = "system" | "light" | "dark";
export type FontSize = "small" | "default" | "large" | "larger";
export type WardLayout = "auto" | "across" | "down";
export type AppearanceSettings = { theme: Theme; fontSize: FontSize; wards: WardLayout };

export const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "Same as device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Root font size for each choice; the browser default is 100% (usually 16px). */
export const FONT_SIZES: { value: FontSize; label: string; percent: number }[] = [
  { value: "small", label: "Small", percent: 87.5 },
  { value: "default", label: "Default", percent: 100 },
  { value: "large", label: "Large", percent: 112.5 },
  { value: "larger", label: "Larger", percent: 125 },
];

export const WARD_LAYOUTS: { value: WardLayout; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "across", label: "Side by side" },
  { value: "down", label: "Under each other" },
];

const KEY = "appearance-settings";
const DEFAULTS: AppearanceSettings = { theme: "system", fontSize: "default", wards: "auto" };
const CHANGED = "appearance-settings-changed";
/** The header colour of a phone's browser or home-screen app, per theme (matches the layout's viewport). */
const THEME_COLOR = { light: "#ffffff", dark: "#09090b" };

let cached: { raw: string | null; value: AppearanceSettings } | null = null;

export function getAppearance(): AppearanceSettings {
  if (typeof localStorage === "undefined") return DEFAULTS;
  const raw = localStorage.getItem(KEY);
  if (cached && cached.raw === raw) return cached.value;
  let value = DEFAULTS;
  try {
    value = { ...DEFAULTS, ...(JSON.parse(raw ?? "{}") as Partial<AppearanceSettings>) };
  } catch {}
  cached = { raw, value };
  return value;
}

export function setAppearance(changes: Partial<AppearanceSettings>) {
  localStorage.setItem(KEY, JSON.stringify({ ...getAppearance(), ...changes }));
  applyAppearance();
  window.dispatchEvent(new Event(CHANGED));
}

/** Puts the current settings on <html>. Also run when the device switches between light and dark. */
export function applyAppearance() {
  const { theme, fontSize } = getAppearance();
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  const percent = FONT_SIZES.find((f) => f.value === fontSize)?.percent ?? 100;
  root.style.fontSize = percent === 100 ? "" : `${percent}%`;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = dark ? THEME_COLOR.dark : THEME_COLOR.light;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useAppearance(): AppearanceSettings {
  return useSyncExternalStore(subscribe, getAppearance, () => DEFAULTS);
}
