import { ArrowRight, Navigation, ShieldAlert, Wallet } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useDestinations, usePlaces, useTrips } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import type { Destination } from "@/api/types";
import { ContourArt, PlaceImage } from "@/components/Art";
import HeroMap from "@/components/HeroMap";
import { DestinationCard, PlaceCard, PlaceCardSkeleton } from "@/components/Cards";
import { Skeleton } from "@/components/ui";
import { dateRange } from "@/lib/format";
import type { PlaceList } from "@/api/types";
import snapshot from "@/data/snapshot.json";

function Spotlight({ d }: { d: Destination }) {
  const { t } = useTranslation();
  return (
    <div key={d.name} className="fade-in flex items-center gap-4 rounded-3xl border border-white/15 bg-white/10 p-3 pe-4 backdrop-blur-md sm:gap-5 sm:p-4">
      <PlaceImage src={d.image_url} name={d.name} category="mountains" className="size-20 shrink-0 rounded-2xl sm:size-24" iconSize={30} />
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-display text-xl font-semibold sm:text-2xl">{d.name}</h2>
        <p className="text-sm text-white/70"><bdi>{d.region}</bdi>{t(", ")}{t(d.count === 1 ? "{{n}} place" : "{{n}} places", { n: d.count })}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Link to={`/plan?destination=${encodeURIComponent(d.name)}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-apricot-500 px-4 text-sm font-semibold text-ink-900 transition hover:bg-white">
            {t("Plan a trip here")} <ArrowRight size={15} className="rtl:rotate-180" />
          </Link>
          <Link to={`/explore?destination=${encodeURIComponent(d.name)}`} className="inline-flex h-9 items-center rounded-full border border-white/30 px-4 text-sm font-semibold transition hover:bg-white/10">
            {t("See places")}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const { t } = useTranslation();
  const { user } = useAuth();
  // A bundled copy shows at once on a first visit. A copy saved last time shows next. Both refresh in the background.
  const dest = useDestinations(snapshot.destinations as Destination[]);
  const places = usePlaces({ limit: 6 }, snapshot.places as PlaceList);
  const trips = useTrips(!!user);
  const active = trips.data?.find((t) => t.status === "active");
  const next = !active ? trips.data?.find((t) => t.status === "planned") : undefined;
  const resume = active ?? next;
  const [picked, setPicked] = useState<string>();
  const current = dest.data?.find((d) => d.name === picked) ?? dest.data?.slice().sort((a, b) => b.count - a.count)[0];

  return (
    <>
      <section className="mx-auto max-w-7xl px-4 pt-4 md:px-8 md:pt-6">
        <div className="relative isolate overflow-hidden rounded-[2rem] bg-ink-900 text-white shadow-float">
          <div className="absolute inset-0 -z-10 opacity-70"><ContourArt seed="hero-karakoram" category="lakes" lines={13} className="mix-blend-soft-light" /></div>
          <div className="absolute inset-0 -z-10 bg-gradient-to-br from-ink-950/85 via-ink-950/70 to-lake-600/50" />
          <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-10 gap-y-6 p-6 md:p-10 lg:grid-cols-[1fr_1.05fr] lg:p-14">
            <div className="min-w-0 lg:col-start-1 lg:row-start-1">
              {resume && (
                <Link to={active ? "/live" : `/trips/${resume.id}`} className="mb-6 inline-flex max-w-full items-center gap-3 rounded-full border border-white/20 bg-white/10 py-1.5 ps-2 pe-4 backdrop-blur transition hover:bg-white/15">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-full ${active ? "bg-apricot-500 text-ink-900" : "bg-lake-100 text-lake-700"}`}><Navigation size={16} /></span>
                  <span className="truncate text-sm font-semibold">{t(active ? "Trip in progress:" : "Up next:")} <bdi>{resume.title}</bdi><bdi className="font-normal text-white/70"> ({dateRange(resume.start_date, resume.days)})</bdi></span>
                  <ArrowRight size={16} className="shrink-0 text-white/70 rtl:rotate-180" />
                </Link>
              )}
              <h1 className="font-display text-[2.5rem] font-semibold leading-[1.03] text-balance sm:text-6xl">
                {t("Find your next journey in Pakistan.")}
              </h1>
              <p className="mt-5 max-w-lg text-lg text-white/75 text-pretty">
                {t("Pick a place on the map, tell Safar what you enjoy, and get a day-by-day plan with a budget. On the road, it follows your trip and keeps help one tap away.")}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/plan" className="inline-flex h-12 items-center gap-2 rounded-full bg-apricot-500 px-6 text-base font-semibold text-ink-900 shadow-soft transition hover:bg-white sm:h-14 sm:px-7">
                  {t("Plan my trip")} <ArrowRight size={18} className="rtl:rotate-180" />
                </Link>
                <Link to="/explore" className="inline-flex h-12 items-center rounded-full border border-white/30 px-6 text-base font-semibold transition hover:bg-white/10 sm:h-14 sm:px-7">
                  {t("Explore places")}
                </Link>
              </div>
            </div>
            <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              {dest.isLoading || !dest.data ? (
                <Skeleton className="mx-auto aspect-[460/430] w-full max-w-[34rem] !bg-white/10" />
              ) : (
                <HeroMap destinations={dest.data} selected={current?.name} onSelect={setPicked} />
              )}
            </div>
            <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-start-2">
              {current && <Spotlight d={current} />}
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(to_right,#000_88%,transparent)]" role="group" aria-label={t("Destinations")}>
                {dest.data?.map((d) => (
                  <button key={d.name} type="button" onClick={() => setPicked(d.name)} aria-pressed={d.name === current?.name}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${d.name === current?.name ? "border-apricot-500 bg-apricot-500 text-ink-900" : "border-white/25 text-white/85 hover:bg-white/10"}`}>
                    {d.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-8 md:px-8">
        <div className="mb-5 flex items-end justify-between">
          <h2 className="font-display text-2xl font-semibold md:text-3xl">{t("Where to?")}</h2>
          <Link to="/explore" className="text-sm font-semibold text-lake-700 hover:underline">{t("All places")}</Link>
        </div>
        <div className="no-scrollbar -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3 md:-mx-8 md:px-8">
          {dest.isLoading
            ? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-64 w-52 shrink-0 rounded-card" />)
            : dest.data?.map((d) => <DestinationCard key={d.name} d={d} className="h-64 w-52 shrink-0 snap-start sm:w-60" />)}
          {dest.isError && <p className="py-6 text-ink-500">{t("Destinations could not be loaded. Check that the server is running.")}</p>}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 md:px-8">
        <div className="grid gap-5 overflow-hidden rounded-[2rem] bg-mist-100 p-6 md:grid-cols-3 md:p-10">
          {[
            { icon: Wallet, t: "A plan that fits your budget", d: "Every itinerary comes with an estimate in rupees, split into stay, food, transport and entry, so you know before you go." },
            { icon: Navigation, t: "Guidance while you travel", d: "Share your location and Safar tracks your progress, shifts the schedule when you run late, and suggests what is close by." },
            { icon: ShieldAlert, t: "Help in one tap", d: "Emergency numbers, nearby hospitals and police, and an SOS message with your live location for the people you trust." },
          ].map((f) => (
            <div key={f.t} className="rounded-3xl bg-white/70 p-6 backdrop-blur">
              <span className="mb-4 grid size-11 place-items-center rounded-2xl bg-lake-600 text-white"><f.icon size={22} /></span>
              <h3 className="font-display text-xl font-semibold">{t(f.t)}</h3>
              <p className="mt-2 text-ink-500">{t(f.d)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-8 md:px-8">
        <h2 className="mb-5 font-display text-2xl font-semibold md:text-3xl">{t("Start with these")}</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {places.isLoading ? Array.from({ length: 3 }, (_, i) => <PlaceCardSkeleton key={i} />) : places.data?.items.map((p) => <PlaceCard key={p.id} place={p} />)}
        </div>
        {places.isError && <p className="rounded-2xl bg-white p-6 text-ink-500 shadow-soft">{t("Places could not be loaded. Check that the server is running.")}</p>}
        {places.data && places.data.items.length === 0 && (
          <p className="rounded-2xl bg-white p-6 text-ink-500 shadow-soft">{t("No places yet. Load them with the seed script.")}</p>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 md:px-8">
        <div className="relative isolate overflow-hidden rounded-[2rem] bg-ink-900 px-6 py-12 text-white md:px-14">
          <div className="absolute inset-0 -z-10 opacity-60"><ContourArt seed="cta-band" category="lakes" lines={14} className="mix-blend-soft-light" /></div>
          <h2 className="max-w-xl font-display text-3xl font-semibold text-balance md:text-4xl">{t("Pick a destination and have a plan in under a minute.")}</h2>
          <Link to="/plan" className="mt-6 inline-flex h-14 items-center gap-2 rounded-full bg-apricot-500 px-7 font-semibold text-ink-900 transition hover:bg-white">{t("Plan a trip")} <ArrowRight size={18} className="rtl:rotate-180" /></Link>
        </div>
      </section>
    </>
  );
}
