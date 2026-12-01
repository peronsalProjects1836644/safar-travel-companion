import { Check, Globe } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES, setLanguage, type Lang } from "@/i18n";

/** Header language switcher. The label always shows the language names in their own script. */
export default function LanguageMenu({ onChange }: { onChange?: (l: Lang) => void }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const current = LANGUAGES.find((l) => l.code === i18n.language) ?? LANGUAGES[0];
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={t("Language")}
        className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-700 transition hover:bg-mist-100">
        <Globe size={18} /> <span lang={current.code}>{current.native}</span>
      </button>
      {open && (
        <div role="menu" className="sheet-in absolute end-0 top-12 z-50 w-48 overflow-hidden rounded-2xl border border-mist-200 bg-white p-1.5 shadow-lift">
          {LANGUAGES.map((l) => (
            <button key={l.code} role="menuitemradio" aria-checked={l.code === current.code} lang={l.code}
              onClick={() => { setOpen(false); void setLanguage(l.code); onChange?.(l.code); }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-mist-100">
              {l.native} {l.code === current.code && <Check size={16} className="text-lake-600" />}
            </button>
          ))}
          <div className="px-3 pb-1.5 pt-1 text-xs text-ink-400">{t("More languages are coming after review.")}</div>
        </div>
      )}
    </div>
  );
}
