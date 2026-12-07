import { ArrowLeft, Bot, CalendarDays, Check, Clock, CloudRain, ExternalLink, Navigation, Pencil, Plus, Sparkles, Trash2, TriangleAlert, Users, Wallet, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { saveTrip } from "@/offline/offline";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "@/api/client";
import { useTripRisk, useAddStop, useCompleteTrip, useDeleteTrip, usePlaces, useRemoveStop, useRenameTrip, useStartTrip, useTrip, useWeather } from "@/api/hooks";
import type { Trip } from "@/api/types";
import ChatPanel from "@/components/ChatPanel";
import RouteCard from "@/components/RouteCard";
import type { RouteOut } from "@/api/types";
import RiskPanel, { RiskDot } from "@/components/RiskPanel";
import MapView, { type MapMarker } from "@/components/MapView";
import { useToast } from "@/components/Toast";
import { Button, Card, Chip, EmptyState, ErrorNote, Input, Sheet, Skeleton, Tag } from "@/components/ui";
import { categoryOf } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { googleDirections } from "@/lib/geo";
import { cap, dateRange, duration, endTime, pkr, priceLabel, shortDate, weekday } from "@/lib/format";

const BAR = ["#1f8a88", "#f0a35e", "var(--color-ink-900)", "#8fd3cf", "#d9822f", "var(--color-ink-500)"];
const BUDGET_LABEL: Record<string, string> = { budget: "Lean", mid: "Comfortable", premium: "Treat yourself" };
const humanize = (k: string) => cap(k.replace(/_/g, " "));

function AddPlaceSheet({ trip, day, open, onClose }: { trip: Trip; day: number; open: boolean; onClose: () => void }) {
  const { t: tr } = useTranslation();
  const [q, setQ] = useState("");
  const toast = useToast();
  const add = useAddStop(trip.id);
  const places = usePlaces({ destination: trip.destination, q, limit: 12 });
  const used = new Set(trip.itinerary.flatMap((d) => d.stops.map((s) => s.place_id)));
  const pick = async (id: string, name: string) => {
    try {
      await add.mutateAsync({ day, place_id: id });
      toast(tr("{{name}} added to day {{day}}", { name, day }));
      onClose();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : tr("Could not add the place."), "error");
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={tr("Add a place to day {{day}}", { day })}>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search in {{place}}", { place: trip.destination })} aria-label={tr("Search places")} className="mb-4" />
      <ul className="space-y-2">
        {places.isLoading && <Skeleton className="h-16" />}
        {places.data?.items.filter((p) => !used.has(p.id)).map((p) => {
          const c = categoryOf(p.category);
          return (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-mist-200 p-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lake-50 text-lake-700"><c.icon size={20} /></span>
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{p.name}</div><div className="text-sm text-ink-500">{c.label}, {duration(p.avg_visit_minutes)}</div></div>
              <Button size="sm" variant="soft" disabled={add.isPending} onClick={() => pick(p.id, p.name)}>{tr("Add")}</Button>
            </li>
          );
        })}
        {places.data && places.data.items.filter((p) => !used.has(p.id)).length === 0 && <p className="py-6 text-center text-ink-500">{tr("No more places match.")}</p>}
      </ul>
    </Sheet>
  );
}

export default function TripDetail() {
  const { t: tr } = useTranslation();
  const { id } = useParams();
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const trip = useTrip(id);
  const riskAll = useTripRisk(id);
  const t = trip.data;
  const [day, setDay] = useState(1);
  const [chat, setChat] = useState(false);
  const [preview, setPreview] = useState<RouteOut | null>(null);
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [title, setTitle] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [startDay, setStartDay] = useState(1);
  const [notice, setNotice] = useState<string | null>((loc.state as { notice?: string | null } | null)?.notice ?? null);

  const rename = useRenameTrip(id ?? "");
  const remove = useRemoveStop(id ?? "");
  const addStop = useAddStop(id ?? "");
  const start = useStartTrip(id ?? "");
  const complete = useCompleteTrip(id ?? "");
  const del = useDeleteTrip();

  // Keep a copy on this device so the itinerary can be opened without a connection.
  const [savedAt, setSavedAt] = useState<boolean | null>(null);
  useEffect(() => { if (t) void saveTrip(t).then(setSavedAt); }, [t]);

  const current = t?.itinerary.find((d) => d.day === day) ?? t?.itinerary[0];
  const first = t?.itinerary[0]?.stops[0];
  const weather = useWeather(first?.lat, first?.lng, 7);
  const dayWeather = weather.data?.daily.find((w) => w.date === current?.date);

  const markers: MapMarker[] = useMemo(
    () => (current?.stops ?? []).map((s, i) => ({ id: s.place_id, lat: s.lat, lng: s.lng, label: String(i + 1), title: s.name, kind: s.visited_at ? "done" : "default" })),
    [current],
  );
  const line = useMemo(
    () => preview?.geometry ?? (current?.stops ?? []).map((s) => [s.lat, s.lng] as [number, number]),
    [current, preview],
  );

  if (trip.isError)
    return <EmptyState icon={<TriangleAlert size={28} />} title="Trip not found" text={(trip.error as ApiError).message} action={<Link to="/trips"><Button>{tr("My trips")}</Button></Link>} />;
  if (!t || !current)
    return <div className="mx-auto max-w-7xl space-y-4 px-4 py-8 md:px-8"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-64 rounded-card" /><Skeleton className="h-96 rounded-card" /></div>;

  const editable = t.status !== "completed";
  const run = async <T,>(fn: () => Promise<T>, ok?: string) => {
    try {
      const r = await fn();
      if (ok) toast(tr(ok));
      return r;
    } catch (e) {
      toast(e instanceof ApiError ? e.message : tr("Something went wrong. Please try again."), "error");
    }
  };
  const b = t.budget;
  const parts = Object.entries(b.breakdown).filter(([, v]) => v > 0);
  const sum = parts.reduce((a, [, v]) => a + v, 0) || 1;
  const fit = { within: ["lake", tr("Within your budget")], borderline: ["apricot", tr("Close to your budget")], over: ["sos", tr("Over your budget")] }[b.fit ?? ""] as ["lake" | "apricot" | "sos", string] | undefined;

  return (
    <div className="mx-auto max-w-7xl px-4 py-4 md:px-8 md:py-8">
      <Link to="/trips" className="mb-4 inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-mist-100"><ArrowLeft size={18} className="rtl:rotate-180" /> {tr("My trips")}</Link>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap gap-2">
            {savedAt && <Tag tone="lake"><Check size={12} /> {tr("Saved for offline")}</Tag>}
            {t.status === "active" && <Tag tone="apricot"><Navigation size={12} /> {tr("In progress")}</Tag>}
            {t.status === "completed" && <Tag>{tr("Completed")}</Tag>}
            <Tag tone={t.source === "ai" ? "lake" : "mist"}>{t.source === "ai" ? <><Sparkles size={12} /> {tr("Planned with AI")}</> : tr("Standard planner")}</Tag>
          </div>
          <h1 dir="auto" className="font-display text-3xl font-semibold text-balance md:text-4xl">{t.title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-ink-500">
            <span className="inline-flex items-center gap-1.5"><CalendarDays size={16} /> {dateRange(t.start_date, t.days)}</span>
            <span className="inline-flex items-center gap-1.5"><Users size={16} /> {tr(t.travelers === 1 ? "{{n}} traveler" : "{{n}} travelers", { n: t.travelers })}</span>
            <span className="inline-flex items-center gap-1.5"><Wallet size={16} /> {tr(BUDGET_LABEL[t.budget_level] ?? cap(t.budget_level))}</span>
          </p>
          {t.summary && <p dir="auto" className="mt-3 max-w-2xl text-ink-700 text-pretty">{t.summary}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {t.status === "active" ? <Link to="/live"><Button variant="accent" size="lg"><Navigation size={18} /> {tr("Open live trip")}</Button></Link>
            : t.status === "planned" && <Button variant="accent" size="lg" onClick={() => { setStartDay(t.active_day || 1); setStarting(true); }}><Navigation size={18} /> {tr("Start trip")}</Button>}
          <Button variant="outline" size="lg" onClick={() => setChat(true)}><Bot size={18} /> {tr("Ask AI")}</Button>
          <Button variant="ghost" size="lg" aria-label={tr("Rename trip")} onClick={() => { setTitle(t.title); setRenaming(true); }}><Pencil size={18} /></Button>
          <Button variant="ghost" size="lg" aria-label={tr("Delete trip")} onClick={() => setDeleting(true)}><Trash2 size={18} /></Button>
        </div>
      </header>

      {notice && (
        <div className="mb-6 flex items-start justify-between gap-3 rounded-2xl bg-apricot-50 p-4 text-sm text-apricot-800" role="status">
          <p>{notice}</p>
          <button onClick={() => setNotice(null)} aria-label={tr("Dismiss")} className="shrink-0"><X size={18} /></button>
        </div>
      )}

      {!notice && t.recommended_days != null && t.days > t.recommended_days && (
        <p className="mb-6 rounded-2xl bg-mist-100 p-4 text-sm text-ink-700">
          {tr(t.recommended_days === 1 ? "Recommended stay is about {{n}} day with the places we have. You can stay longer, and the extra days are open for you to rest or explore." : "Recommended stay is about {{n}} days with the places we have. You can stay longer, and the extra days are open for you to rest or explore.", { n: t.recommended_days })}
        </p>
      )}

      <div className="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label={tr("Days")}>
        {t.itinerary.map((d) => (
          <button key={d.day} role="tab" aria-selected={d.day === current.day} onClick={() => setDay(d.day)}
            className={cn("shrink-0 rounded-2xl border px-4 py-2.5 text-start transition-all", d.day === current.day ? "border-ink-900 bg-ink-900 text-white shadow-soft" : "border-mist-300 bg-white hover:border-ink-400")}>
            <div className="text-sm font-semibold">{tr("Day {{n}}", { n: d.day })}<RiskDot status={riskAll.data?.days.find((x) => x.day === d.day)?.status} /></div>
            <div className={cn("text-xs", d.day === current.day ? "text-mist-200" : "text-ink-500")}>{weekday(d.date)} {shortDate(d.date)}</div>
          </button>
        ))}
      </div>

      {t.status !== "completed" && <div className="mb-4"><RouteCard trip={t} day={current.day} onPreview={setPreview} /></div>}
      {t.status !== "completed" && <RiskPanel key={`${t.id}-${current.day}`} trip={t} day={current.day} />}

      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        <section aria-label={tr("Day {{n}} stops", { n: current.day })}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 dir="auto" className="font-display text-2xl font-semibold">{current.theme}</h2>
              <p className="text-sm text-ink-500">{current.stops.length === 0 ? tr("No stops planned") : tr("{{n}} stops", { n: current.stops.length }) + (current.distance_km ? tr(", about {{km}} km between them (estimate)", { km: current.distance_km }) : "")}</p>
            </div>
            {dayWeather && (
              <Tag tone={dayWeather.is_wet ? "sos" : "lake"} className="!px-3 !py-1.5 !text-sm">
                {dayWeather.is_wet ? <CloudRain size={15} /> : null} {tr("{{a}} to {{b}}", { a: Math.round(dayWeather.temp_min_c), b: Math.round(dayWeather.temp_max_c) + "°" })}, {tr(dayWeather.label).toLowerCase()}
              </Tag>
            )}
          </div>

          {current.stops.length === 0 && (
            <Card className="p-5 text-ink-700">
              <p className="font-display text-lg font-semibold text-ink-900">{tr("A free day")}</p>
              <p className="mt-1 text-[15px]">{tr("Nothing is planned here. Rest, repeat a favourite stop or wander. While you travel, the live companion suggests places nearby.")}{editable ? " " + tr("You can also add a place below.") : ""}</p>
            </Card>
          )}
          <ol className="relative space-y-4 ps-0">
            {current.stops.map((s, i) => {
              const c = categoryOf(s.category);
              const key = `${current.day}-${i}`;
              return (
                <li key={key} className="relative flex gap-4">
                  <div className="flex flex-col items-center">
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold", s.visited_at ? "bg-lake-600 text-white" : "bg-ink-900 text-white")}>{s.visited_at ? <Check size={16} /> : i + 1}</span>
                    {i < current.stops.length - 1 && <span className="mt-1 w-0.5 flex-1 bg-mist-300" />}
                  </div>
                  <Card className="mb-1 flex-1 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-lake-700"><Clock size={14} /> {tr("{{a}} to {{b}}", { a: s.start_time, b: endTime(s.start_time, s.duration_min) })}<span className="font-normal text-ink-400">({duration(s.duration_min)})</span></div>
                        <Link dir="auto" to={`/places/${s.place_id}`} className="font-display text-lg font-semibold leading-snug hover:text-lake-700">{s.name}</Link>
                      </div>
                      {editable && !s.visited_at && (
                        confirmRemove === key ? (
                          <div className="flex shrink-0 gap-1.5">
                            <Button size="sm" variant="danger" loading={remove.isPending} onClick={async () => { await run(() => remove.mutateAsync({ day: current.day, index: i }), "Stop removed"); setConfirmRemove(null); }}>{tr("Remove")}</Button>
                            <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(null)}>{tr("Keep")}</Button>
                          </div>
                        ) : (
                          <button onClick={() => setConfirmRemove(key)} aria-label={tr("Remove {{name}}", { name: s.name })} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-400 transition hover:bg-sos-100 hover:text-sos-600"><Trash2 size={17} /></button>
                        )
                      )}
                    </div>
                    {s.tip && <p dir="auto" className="mt-2 text-[15px] text-ink-700">{s.tip}</p>}
                    <div className="mt-3 flex flex-wrap gap-1.5"><Tag tone="lake"><c.icon size={12} /> {c.label}</Tag><Tag title={tr("Estimated cost level, not a live price")}>{priceLabel(s.price_level)}</Tag><Tag>{tr(s.indoor ? "Indoors" : "Outdoors")}</Tag></div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-mist-200 pt-3">
                      <a href={googleDirections(s.lat, s.lng)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-mist-300 px-3 text-sm font-semibold text-ink-700 transition hover:border-ink-400"><ExternalLink size={14} /> {tr("Directions")}</a>
                      {editable && !s.visited_at && t.itinerary.length > 1 && (
                        <select aria-label={tr("Move to another day")} value="" disabled={addStop.isPending || remove.isPending}
                          onChange={async (e) => {
                            const to = Number(e.target.value);
                            if (!to) return;
                            const removed = await run(() => remove.mutateAsync({ day: current.day, index: i }));
                            if (!removed) return;
                            const added = await run(() => addStop.mutateAsync({ day: to, place_id: s.place_id }), tr("Moved to day {{n}}", { n: to }));
                            if (!added) await run(() => addStop.mutateAsync({ day: current.day, place_id: s.place_id }));
                          }}
                          className="h-9 cursor-pointer rounded-full border border-mist-300 bg-white px-3 text-sm font-semibold text-ink-700">
                          <option value="">{tr("Move to another day")}</option>
                          {t.itinerary.filter((d) => d.day !== current.day).map((d) => <option key={d.day} value={d.day}>{tr("Move to day {{n}}", { n: d.day })}</option>)}
                        </select>
                      )}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ol>
          {editable && <Button variant="outline" className="mt-2 w-full" onClick={() => setAdding(true)}><Plus size={18} /> {tr("Add a place to day {{day}}", { day: current.day })}</Button>}
        </section>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="h-72 overflow-hidden rounded-card border border-mist-200 shadow-soft md:h-96">
            <MapView markers={markers} line={line} road={preview?.geometry_source === "osrm"} />
          </div>
          <p className="-mt-2 text-xs text-ink-400">{preview?.geometry_source === "osrm" ? tr("The solid line follows roads (estimate).") : tr("Dotted lines connect stops in order. They are not driving routes.")}</p>

          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold">{tr("Estimated budget")}</h3>
                <p className="mt-1 font-display text-3xl font-semibold">{pkr(b.total)}</p>
                <p className="text-sm text-ink-500">{tr("{{p}} per person, range {{a}} to {{b}}", { p: pkr(b.per_person), a: pkr(b.low), b: pkr(b.high) })}</p>
              </div>
              {fit && <Tag tone={fit[0]}>{fit[1]}</Tag>}
            </div>
            <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-mist-100" role="img" aria-label={tr("Budget breakdown")}>
              {parts.map(([k, v], i) => <span key={k} style={{ width: `${(v / sum) * 100}%`, background: BAR[i % BAR.length] }} />)}
            </div>
            <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              {parts.map(([k, v], i) => <li key={k} className="flex items-center justify-between gap-2"><span className="flex items-center gap-2"><i className="size-2.5 rounded-full" style={{ background: BAR[i % BAR.length] }} />{tr(humanize(k))}</span><span className="whitespace-nowrap font-semibold tabular-nums">{pkr(v)}</span></li>)}
            </ul>
            <p className="mt-3 text-xs text-ink-400">{tr(b.note)}</p>
          </Card>

          {t.tips.length > 0 && (
            <Card className="p-5">
              <h3 className="mb-2 font-display text-lg font-semibold">{tr("Good to know")}</h3>
              <ul className="space-y-2 text-[15px] text-ink-700">{t.tips.map((tip, i) => <li key={i} className="flex gap-2"><Check size={17} className="mt-1 shrink-0 text-lake-600" />{tip}</li>)}</ul>
            </Card>
          )}
          {editable && t.status === "active" && (
            <Button variant="soft" className="w-full" loading={complete.isPending} onClick={() => run(() => complete.mutateAsync(undefined as never), "Trip marked as completed")}>{tr("Mark trip as completed")}</Button>
          )}
        </aside>
      </div>

      <Sheet open={chat} onClose={() => setChat(false)} title="Ask about this trip" wide>
        <ChatPanel tripId={t.id} suggestions={[tr("What should I pack?"), tr("Is day {{n}} too busy?", { n: current.day }), tr("Where should I eat?")]} />
      </Sheet>
      <AddPlaceSheet trip={t} day={current.day} open={adding} onClose={() => setAdding(false)} />

      <Sheet open={starting} onClose={() => setStarting(false)} title="Start your trip">
        <p className="mb-4 text-ink-500">{tr("Safar will follow your progress through the day you choose. You can switch days later.")}</p>
        <div className="mb-6 flex flex-wrap gap-2">{t.itinerary.map((d) => <Chip key={d.day} active={startDay === d.day} onClick={() => setStartDay(d.day)}>{tr("Day {{n}}", { n: d.day })}</Chip>)}</div>
        <Button size="lg" className="w-full" loading={start.isPending} onClick={async () => { if (await run(() => start.mutateAsync(startDay))) nav("/live"); }}><Navigation size={18} /> {tr("Start day {{n}}", { n: startDay })}</Button>
      </Sheet>

      <Sheet open={renaming} onClose={() => setRenaming(false)} title="Rename trip">
        <form onSubmit={async (e) => { e.preventDefault(); if (title.trim() && (await run(() => rename.mutateAsync(title.trim()), "Trip renamed"))) setRenaming(false); }} className="space-y-4">
          <Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} aria-label={tr("Trip name")} autoFocus />
          <Button size="lg" className="w-full" loading={rename.isPending} disabled={!title.trim()}>{tr("Save name")}</Button>
        </form>
      </Sheet>

      <Sheet open={deleting} onClose={() => setDeleting(false)} title="Delete this trip?">
        <p className="mb-5 text-ink-500">{tr("This removes the plan and cannot be undone.")}</p>
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={() => setDeleting(false)}>{tr("Keep trip")}</Button>
          <Button variant="danger" className="flex-1" loading={del.isPending} onClick={async () => { if (await run(() => del.mutateAsync(t.id), "Trip deleted")) nav("/trips", { replace: true }); }}>{tr("Delete")}</Button>
        </div>
      </Sheet>
      {weather.isError && <div className="mt-6"><ErrorNote message="The weather forecast is unavailable right now." /></div>}
    </div>
  );
}
