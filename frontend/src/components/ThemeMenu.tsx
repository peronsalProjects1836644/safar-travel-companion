import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTheme, type ThemePref } from "@/lib/theme";

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "Match my phone", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/** Header theme switcher: follow the phone, or choose light or dark. The choice is remembered. */
export default function ThemeMenu() {
  const { t } = useTranslation();
  const { pref, resolved, set } = useTheme();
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
  const Icon = resolved === "dark" ? Moon : Sun;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={t("Theme")}
        className="grid size-10 place-items-center rounded-full text-ink-700 transition hover:bg-mist-100">
        <Icon size={18} />
      </button>
      {open && (
        <div role="menu" className="sheet-in absolute end-0 top-12 z-50 w-52 overflow-hidden rounded-2xl border border-mist-200 bg-white p-1.5 shadow-lift">
          {OPTIONS.map((o) => (
            <button key={o.value} role="menuitemradio" aria-checked={pref === o.value}
              onClick={() => { set(o.value); setOpen(false); }}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-mist-100">
              <span className="inline-flex items-center gap-2.5"><o.icon size={17} /> {t(o.label)}</span>
              {pref === o.value && <Check size={16} className="text-lake-600" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
