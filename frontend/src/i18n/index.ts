import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en";
import ur from "./ur";

export const LANGUAGES = [
  { code: "en", label: "English", native: "English", dir: "ltr" },
  { code: "ur", label: "Urdu", native: "اردو", dir: "rtl" },
] as const;
export type Lang = (typeof LANGUAGES)[number]["code"];

const KEY = "safar.lang";
export function savedLanguage(): Lang | null {
  try {
    const v = localStorage.getItem(KEY);
    return LANGUAGES.some((l) => l.code === v) ? (v as Lang) : null;
  } catch {
    return null;
  }
}

function apply(lng: Lang) {
  const l = LANGUAGES.find((x) => x.code === lng)!;
  document.documentElement.lang = l.code;
  document.documentElement.dir = l.dir;
}

export function setLanguage(lng: Lang) {
  try {
    localStorage.setItem(KEY, lng);
  } catch {
    /* storage unavailable: the choice just will not survive a reload */
  }
  apply(lng);
  return i18n.changeLanguage(lng);
}

const start: Lang = savedLanguage() ?? "en";
i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ur: { translation: ur } },
  lng: start,
  fallbackLng: "en",
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});
apply(start);

export default i18n;
