import i18n from "@/i18n";

const t = (k: string, o?: Record<string, unknown>) => i18n.t(k, o ?? {}) as string;
const loc = () => (i18n.language === "ur" ? "ur-PK-u-nu-latn" : "en-GB");

export const pkr = (n: number) => t("Rs {{n}}", { n: Math.round(n).toLocaleString("en-PK") });

/** 95 -> "1 h 35 min", 45 -> "45 min" */
export function duration(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h && m) return t("{{h}} h {{m}} min", { h, m });
  return h ? t("{{h}} h", { h }) : t("{{m}} min", { m });
}

const month = (d: Date) => d.toLocaleDateString(loc(), { month: "short" });
export function shortDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return `${d.getDate()} ${month(d)}`;
}
export function dateRange(startIso: string, days: number): string {
  const s = new Date(startIso + "T00:00:00");
  const e = new Date(s);
  e.setDate(e.getDate() + days - 1);
  const a = `${s.getDate()} ${month(s)}`;
  const b = `${e.getDate()} ${month(e)}`;
  return days === 1 ? a : t("{{a}} to {{b}}", { a, b });
}
export function weekday(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString(loc(), { weekday: "short" });
}
export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return t("just now");
  if (s < 3600) return t("{{n}} min ago", { n: Math.round(s / 60) });
  if (s < 86400) return t("{{n}} h ago", { n: Math.round(s / 3600) });
  return t("{{n}} days ago", { n: Math.round(s / 86400) });
}
export const isoToday = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
export const addDaysIso = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
/** "09:00" + 90 -> "10:30" */
export function endTime(start: string, minutes: number): string {
  const [h, m] = start.split(":").map(Number);
  const t = (h * 60 + m + minutes) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
export const priceLabel = (level: number) => ["Free", "Low cost", "Moderate", "Premium"].map((x) => t(x))[level] ?? "";
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The server sends reasons as one English string. Translate each known piece. */
export function reasonText(r: string): string {
  return r
    .replace(/([\d.]+) km away/, (_, n) => t("{{n}} km away", { n }))
    .replace("indoors, good for wet weather", t("indoors, good for wet weather"))
    .replace("matches your interests", t("matches your interests"))
    .replace(/, /g, i18n.language === "ur" ? "، " : ", ");
}
