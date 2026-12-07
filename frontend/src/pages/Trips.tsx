import { CalendarDays, Luggage, Navigation, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useTrips } from "@/api/hooks";
import { ContourArt } from "@/components/Art";
import { Button, EmptyState, ErrorNote, PageTitle, Skeleton, Tag } from "@/components/ui";
import { dateRange } from "@/lib/format";

const statusTag = (t: (k: string) => string) => ({ active: <Tag tone="apricot"><Navigation size={12} /> {t("In progress")}</Tag>, planned: <Tag tone="lake">{t("Planned")}</Tag>, completed: <Tag>{t("Completed")}</Tag> }) as const;

export default function Trips() {
  const { t: tr } = useTranslation();
  const tags = statusTag(tr);
  const trips = useTrips();
  const order = { active: 0, planned: 1, completed: 2 } as Record<string, number>;
  const list = [...(trips.data ?? [])].sort((a, b) => order[a.status] - order[b.status] || b.created_at.localeCompare(a.created_at));
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-10">
      <PageTitle title="My trips" right={<Link to="/plan"><Button variant="accent">{tr("New trip")}</Button></Link>} />
      {trips.isError && <ErrorNote message="Your trips could not be loaded." onRetry={() => trips.refetch()} />}
      {trips.isLoading && <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-card" />)}</div>}
      {trips.data && list.length === 0 && (
        <EmptyState icon={<Luggage size={28} />} title="No trips yet" text="Plan your first trip and it will show up here." action={<Link to="/plan"><Button size="lg">{tr("Plan a trip")}</Button></Link>} />
      )}
      <div className="space-y-4">
        {list.map((t) => (
          <Link key={t.id} to={`/trips/${t.id}`} className="fade-in group flex overflow-hidden rounded-card border border-mist-200/70 bg-white shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift active:translate-y-0 active:scale-[0.99]">
            <div className="hidden w-44 shrink-0 sm:block"><ContourArt seed={t.destination} category="mountains" /></div>
            <div className="min-w-0 flex-1 p-5">
              <div className="mb-2 flex flex-wrap items-center gap-2">{tags[t.status as keyof typeof tags]}{t.source === "ai" && <Tag tone="mist">{tr("Planned with AI")}</Tag>}</div>
              <h2 dir="auto" className="truncate font-display text-xl font-semibold">{t.title}</h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-500">
                <span className="inline-flex items-center gap-1.5"><CalendarDays size={15} /> {dateRange(t.start_date, t.days)}</span>
                <span className="inline-flex items-center gap-1.5"><Users size={15} /> {tr("{{n}} stops, {{d}} {{unit}}", { n: t.stop_count, d: t.days, unit: tr(t.days === 1 ? "day" : "days") })}</span>
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
