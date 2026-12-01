import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES, savedLanguage, setLanguage } from "@/i18n";
import { Button, Sheet } from "./ui";

/** Shown once on first launch. Skipping keeps English and does not ask again. */
export default function LanguagePrompt() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(() => savedLanguage() === null);
  const pick = (code: "en" | "ur") => { void setLanguage(code); setOpen(false); };
  return (
    <Sheet open={open} onClose={() => pick("en")} title="Choose your language / اپنی زبان چنیں">
      <p className="mb-4 text-ink-500">{t("You can change this any time from the menu at the top.")}</p>
      <div className="grid gap-3">
        {LANGUAGES.map((l) => (
          <button key={l.code} lang={l.code} onClick={() => pick(l.code)} className="flex h-16 items-center justify-between rounded-2xl border border-mist-300 px-5 text-lg font-semibold transition hover:border-lake-500 hover:bg-lake-50">
            {l.native}<span className="text-sm font-normal text-ink-400">{l.label}</span>
          </button>
        ))}
      </div>
      <Button variant="ghost" className="mt-4 w-full" onClick={() => pick("en")}>{t("Skip")}</Button>
    </Sheet>
  );
}
