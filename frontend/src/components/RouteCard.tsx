import { ArrowDown, ArrowUp, Check, Lock, LockOpen, Route as RouteIcon, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import i18n from "i18next";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import { useDayRoute } from "@/api/hooks";
import type { RouteOut, Trip } from "@/api/types";
import { Button, Card, Tag } from "@/components/ui";
import { useToast } from "@/components/Toast";

type Props = { trip: Trip; day: number; onPreview: (r: RouteOut | null) => void };

const mins = (m: number) => (m >= 60 ? i18n.t("{{h}} h {{m}} min", { h: Math.floor(m / 60), m: m % 60 }) : i18n.t("{{m}} min", { m }));

const STALE = " The road data is older than usual.";

export default function RouteCard({ trip, day, onPreview }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const d = trip.itinerary.find((x) => x.day === day);
  const stops = d?.stops ?? [];
  const visited = stops.some((s) => s.visited_at);
  const route = useDayRoute(trip.id, day);
  const [locked, setLocked] = useState<string[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [res, setRes] = useState<RouteOut | null>(null);

  // A different day or a changed itinerary starts fresh.
  const sig = stops.map((s) => s.place_id).join("|");
  useEffect(() => {
    setOrder(stops.map((s) => s.place_id));
    setLocked(stops.filter((s) => (s as { locked?: boolean }).locked).map((s) => s.place_id));
    setRes(null);
    onPreview(null);
  }, [day, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  if (stops.length < 2 || trip.status === "completed") return null;
  const name = (id: string) => stops.find((s) => s.place_id === id)?.name ?? id;

  const call = async (body: Parameters<typeof route.mutateAsync>[0], ok?: string) => {
    try {
      const r = await route.mutateAsync(body);
      setRes(r);
      setOrder(r.order);
      onPreview(r.applied ? null : r);
      if (ok) toast(ok);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t("Something went wrong. Please try again."), "error");
    }
  };
  const toggle = (id: string) => setLocked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const move = (i: number, dir: -1 | 1) => {
    const o = [...order];
    [o[i], o[i + dir]] = [o[i + dir], o[i]];
    setOrder(o);
    setRes(null);
    onPreview(null);
  };
  const legs = (a: string, b: string) => res?.legs.find((l) => l.from_place_id === a && l.to_place_id === b);
  const pending = res && !res.applied;
  const saved = Math.max(0, (res?.current_total_min ?? 0) - (res?.total_min ?? 0));

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-display text-lg font-semibold"><RouteIcon size={18} /> {t("Route for day {{n}}", { n: day })}</h3>
          <p className="text-sm text-ink-500">{t("Check the order of stops and the travel time between them.")}</p>
        </div>
        {res && <Tag tone={res.source === "osrm" ? "lake" : "apricot"}>{res.source === "osrm" ? t("Road estimate") : t("Straight-line estimate")}</Tag>}
      </div>

      {visited && <p className="rounded-2xl bg-mist-100 p-3 text-sm text-ink-600">{t("This day has visited stops, so its order can no longer be changed.")}</p>}

      <ol className="space-y-1.5">
        {order.map((id, i) => {
          const leg = i > 0 ? legs(order[i - 1], id) : undefined;
          return (
            <li key={id}>
              {leg && (
                <div className="ms-4 border-s-2 border-dashed border-mist-300 py-1 ps-4 text-xs text-ink-500">
                  {leg.reachable && leg.distance_km != null && leg.duration_min != null
                    ? <><bdi dir="ltr">{leg.distance_km.toFixed(1)} km</bdi> · <bdi>{mins(leg.duration_min)}</bdi></>
                    : t("No road connection found")}
                </div>
              )}
              <div className="flex items-center gap-2 rounded-2xl border border-mist-200 px-3 py-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink-900 text-xs font-bold text-white">{i + 1}</span>
                <bdi className="min-w-0 flex-1 truncate text-sm font-medium">{name(id)}</bdi>
                <button type="button" disabled={visited} onClick={() => toggle(id)} aria-pressed={locked.includes(id)}
                  aria-label={locked.includes(id) ? t("Unlock stop position") : t("Keep this stop at this position")}
                  className="grid size-8 place-items-center rounded-full text-ink-600 hover:bg-mist-100 disabled:opacity-40">
                  {locked.includes(id) ? <Lock size={16} className="text-apricot-600" /> : <LockOpen size={16} />}
                </button>
                <button type="button" disabled={visited || i === 0} onClick={() => move(i, -1)} aria-label={t("Move up")} className="grid size-8 place-items-center rounded-full hover:bg-mist-100 disabled:opacity-30"><ArrowUp size={16} /></button>
                <button type="button" disabled={visited || i === order.length - 1} onClick={() => move(i, 1)} aria-label={t("Move down")} className="grid size-8 place-items-center rounded-full hover:bg-mist-100 disabled:opacity-30"><ArrowDown size={16} /></button>
              </div>
            </li>
          );
        })}
      </ol>

      {res && (
        <div className="space-y-2 rounded-2xl bg-lake-50 p-4 text-sm">
          <div className="font-semibold">{t("Total: {{km}} km, about {{time}}", { km: res.total_km.toFixed(1), time: mins(res.total_min) })}</div>
          {pending && res.changed && saved > 0 && <div className="text-lake-700">{t("About {{m}} min less than the current order.", { m: saved })}</div>}
          {pending && !res.changed && res.algorithm && <div className="text-ink-600">{t("The current order is already the shortest this method found.")}</div>}
          <div className="text-ink-600">{t(res.note.replace(STALE, ""))}{res.note.includes(STALE) ? ` ${t(STALE.trim())}` : ""}</div>
          <div className="text-xs text-ink-500">{t("Calculated {{at}}.", { at: new Date(res.fetched_at).toLocaleTimeString(undefined, { timeStyle: "short" }) })}{res.algorithm ? ` ${t("Order found with nearest-neighbour and 2-opt, a fast heuristic that is not guaranteed to be the best possible.")}` : ""}</div>
          {res.geometry_source === "straight" && <div className="text-xs text-ink-500">{t("The map line goes stop to stop and does not follow roads.")}</div>}
          {res.unreachable.length > 0 && (
            <div className="flex gap-2 rounded-xl bg-apricot-100 p-3 text-ink-800"><TriangleAlert size={16} className="mt-0.5 shrink-0" />
              <span>{t("No road connection found for: {{names}}. Check these stops.", { names: res.unreachable.map(name).join(", ") })}</span></div>
          )}
        </div>
      )}

      {!visited && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" loading={route.isPending} onClick={() => call({ optimize: true, locked, apply: false })}>{t("Suggest best order")}</Button>
          <Button variant="outline" size="sm" loading={route.isPending} onClick={() => call({ order, locked, apply: false })}>{t("Recalculate")}</Button>
          {pending && <Button size="sm" loading={route.isPending} onClick={() => call({ order: res.order, locked, apply: true }, t("Route saved"))}><Check size={16} /> {t("Use this order")}</Button>}
        </div>
      )}
    </Card>
  );
}
