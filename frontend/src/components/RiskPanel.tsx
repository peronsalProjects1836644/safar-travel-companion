import { ChevronDown, ChevronUp, CircleCheck, CircleHelp, Info, ShieldAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import { useAddStop, useSwapDays, useTripRisk } from "@/api/hooks";
import type { RiskDay, RiskFactor, RiskStatus, Trip } from "@/api/types";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/format";
import { useToast } from "./Toast";
import { Button, Skeleton } from "./ui";

const LOOK: Record<RiskStatus, { box: string; icon: typeof Info; title: string }> = {
  ok: { box: "border-lake-300 bg-lake-50 text-lake-700", icon: CircleCheck, title: "No concerns found" },
  watch: { box: "border-apricot-500/60 bg-apricot-50 text-apricot-800", icon: Info, title: "Keep an eye on this day" },
  warning: { box: "border-sos-600/50 bg-sos-100 text-sos-700", icon: TriangleAlert, title: "Warning for this day" },
  insufficient: { box: "border-mist-300 bg-mist-100 text-ink-700", icon: CircleHelp, title: "Insufficient information" },
};
const FACTOR_LABEL: Record<string, string> = { ok: "No concern", watch: "Watch", warning: "Warning", missing: "No data" };
const keptKey = (trip: string, day: number) => `safar.risk-kept.${trip}.${day}`;
const wasKept = (trip: string, day: number) => { try { return sessionStorage.getItem(keptKey(trip, day)) === "1"; } catch { return false; } };

function FactorRow({ f }: { f: RiskFactor }) {
  const { t } = useTranslation();
  return (
    <li className="rounded-xl bg-white/70 p-3 text-sm text-ink-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink-900">{t(f.label)} <span className="font-normal text-ink-500">({f.weight}%)</span></span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", f.status === "missing" ? "bg-mist-200 text-ink-700" : f.status === "warning" ? "bg-sos-100 text-sos-700" : f.status === "watch" ? "bg-apricot-100 text-apricot-800" : "bg-lake-100 text-lake-700")}>{t(FACTOR_LABEL[f.status] ?? f.status)}</span>
      </div>
      <p className="mt-1">{t(f.detail)}</p>
      <p className="mt-1 text-xs text-ink-500">
        {f.source ? t("Source: {{s}}.", { s: t(f.source) }) : t("No source yet")}
        {f.fetched_at && <> {t("Checked {{when}}.", { when: timeAgo(f.fetched_at) })}</>}
        {f.stale && <> <b className="text-apricot-800">{t("This data is out of date.")}</b></>}
      </p>
    </li>
  );
}

export function RiskDot({ status }: { status?: RiskStatus }) {
  const { t } = useTranslation();
  if (!status || status === "ok") return null;
  const c = status === "warning" ? "bg-sos-600" : status === "watch" ? "bg-apricot-500" : "bg-ink-300";
  return <span className={cn("ms-1.5 inline-block size-2 rounded-full", c)} role="img" aria-label={t(LOOK[status].title)} />;
}

export default function RiskPanel({ trip, day }: { trip: Trip; day: number }) {
  const { t } = useTranslation();
  const toast = useToast();
  const risk = useTripRisk(trip.id);
  const swap = useSwapDays(trip.id);
  const add = useAddStop(trip.id);
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState(() => wasKept(trip.id, day));
  const d: RiskDay | undefined = risk.data?.days.find((x) => x.day === day);

  if (risk.isLoading) return <Skeleton className="mb-6 h-20 rounded-2xl" />;
  if (risk.isError || !d)
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-mist-300 bg-mist-100 px-4 py-3 text-sm text-ink-700" role="status">
        <span>{t("The risk check could not run. Insufficient information, so nothing is assumed to be safe.")}</span>
        <button onClick={() => risk.refetch()} className="font-semibold underline underline-offset-2">{t("Try again")}</button>
      </div>
    );

  const look = LOOK[d.status];
  const Icon = look.icon;
  const lead = d.factors.find((f) => f.key === "weather" && f.risk !== null && f.risk >= 40) ?? d.factors.find((f) => f.risk !== null && f.risk >= 40) ?? d.factors.find((f) => f.key === "weather");
  const s = d.suggestion;
  const keep = () => { try { sessionStorage.setItem(keptKey(trip.id, day), "1"); } catch { /* not kept across reloads */ } setKept(true); };
  const doSwap = async () => {
    if (!s?.with_day) return;
    try { await swap.mutateAsync({ day_a: day, day_b: s.with_day }); toast(t("Days swapped")); } catch (e) { toast(e instanceof ApiError ? e.message : t("Something went wrong. Please try again."), "error"); }
  };
  const addPlace = async (id: string, name: string) => {
    try { await add.mutateAsync({ day, place_id: id }); toast(t("{{name}} added to day {{day}}", { name, day })); risk.refetch(); } catch (e) { toast(e instanceof ApiError ? e.message : t("Could not add the place."), "error"); }
  };

  return (
    <section className={cn("mb-6 rounded-2xl border p-4", look.box)} aria-label={t("Risk notice for day {{n}}", { n: day })}>
      <div className="flex items-start gap-3">
        <Icon size={22} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-semibold leading-snug">{t(look.title)}</h3>
          <p className="mt-0.5 text-[15px] text-ink-700">{t(d.headline)}{lead && d.status !== "ok" && d.status !== "insufficient" ? " " + t(lead.detail) : ""}</p>
          {d.status === "insufficient" && lead && <p className="mt-0.5 text-sm text-ink-700">{t(lead.detail)}</p>}
          <p className="mt-1 text-xs text-ink-500">{t("Data coverage {{n}}%. Not an official safety rating.", { n: d.coverage })} {t("Checked {{when}}.", { when: timeAgo(risk.data!.generated_at) })}</p>

          {s && !kept && (
            <div className="mt-3 rounded-xl bg-white/80 p-3 text-sm text-ink-700">
              <p>{t(s.text)}</p>
              {s.type === "indoor" && (
                <ul className="mt-2 space-y-1.5">
                  {s.places.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2"><span className="font-semibold">{p.name}</span>
                      <Button size="sm" variant="soft" loading={add.isPending} onClick={() => addPlace(p.id, p.name)}>{t("Add")}</Button></li>
                  ))}
                </ul>
              )}
              <div className="mt-2.5 flex flex-wrap gap-2">
                {s.type === "swap_days" && s.with_day && <Button size="sm" loading={swap.isPending} onClick={doSwap}>{t("Swap with day {{n}}", { n: s.with_day })}</Button>}
                <Button size="sm" variant="outline" onClick={keep}>{t("Keep my plan")}</Button>
              </div>
            </div>
          )}
          {s && kept && <p className="mt-2 text-sm text-ink-500">{t("You chose to keep your plan.")} <button className="font-semibold underline underline-offset-2" onClick={() => { try { sessionStorage.removeItem(keptKey(trip.id, day)); } catch { /* ignore */ } setKept(false); }}>{t("Show the suggestion")}</button></p>}

          <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold underline-offset-2 hover:underline">
            <ShieldAlert size={15} /> {t("Why this notice")} {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {open && (
            <div className="mt-3 space-y-2">
              <ul className="space-y-2">{d.factors.map((f) => <FactorRow key={f.key} f={f} />)}</ul>
              <p className="text-xs text-ink-500">{t(risk.data!.disclaimer)}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
