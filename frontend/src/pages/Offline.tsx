import { Check, Copy, MapPinOff, Phone, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, EmptyState, Tag } from "@/components/ui";
import i18n from "@/i18n";
import { loadLocation, loadProfile, loadTrips, useOnline, type SavedLocation, type SavedProfile, type SavedTrip } from "@/offline/offline";

// Bundled with the app so they are available with no connection. They are the usual national
// numbers, not checked for the area you are in.
const NUMBERS = [
  { label: "Police", number: "15" },
  { label: "Rescue 1122", number: "1122" },
  { label: "Edhi Ambulance", number: "115" },
  { label: "Fire Brigade", number: "16" },
  { label: "Motorway Police", number: "130" },
];

const intl = (phone: string) => "+" + phone.replace(/^\+/, "");
const when = (iso: string) => new Date(iso).toLocaleString(i18n.language === "ur" ? "ur-PK" : undefined, { dateStyle: "medium", timeStyle: "short" });

export default function Offline() {
  const { t } = useTranslation();
  const online = useOnline();
  const [trips, setTrips] = useState<SavedTrip[]>([]);
  const [profile, setProfile] = useState<SavedProfile | undefined>();
  const [loc, setLoc] = useState<SavedLocation | undefined>();
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([loadTrips(), loadProfile(), loadLocation()]).then(([a, b, c]) => {
      setTrips(a); setProfile(b); setLoc(c); setReady(true);
      if (a[0]) setOpen(a[0].trip.id);
    });
  }, []);

  const who = profile?.name ?? "";
  const message = [
    t("I need help. This is {{name}}.", { name: who || t("a Safar traveller") }),
    loc ? t("My last known location: https://www.openstreetmap.org/?mlat={{lat}}&mlon={{lng}} (saved {{at}}).", { lat: loc.lat.toFixed(5), lng: loc.lng.toFixed(5), at: when(loc.at) }) : t("My location is not available."),
  ].join(" ");
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* shown on screen to copy by hand */ }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 md:px-8">
      <div>
        <Tag tone={online ? "lake" : "apricot"}><WifiOff size={12} /> {online ? t("Online") : t("Offline")}</Tag>
        <h1 className="mt-3 font-display text-3xl font-semibold md:text-4xl">{t("Offline mode")}</h1>
        <p className="mt-2 text-ink-600">{t("What this phone saved while it had a connection.")}</p>
      </div>

      <Card className="space-y-3 p-5">
        <h2 className="font-display text-xl font-semibold">{t("Emergency numbers")}</h2>
        <p className="text-sm text-ink-500">{t("National numbers saved in the app. Not checked for where you are right now.")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {NUMBERS.map((n) => (
            <a key={n.number} href={`tel:${n.number}`} className="flex items-center gap-2 rounded-2xl bg-sos-100 px-4 py-3 font-semibold text-sos-700">
              <Phone size={16} /> <span><span className="block text-xl leading-none">{n.number}</span><span className="text-xs font-medium">{t(n.label)}</span></span>
            </a>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="font-display text-xl font-semibold">{t("Your emergency contacts")}</h2>
        {!ready ? null : profile && profile.contacts.length ? (
          <ul className="space-y-2">
            {profile.contacts.map((c) => (
              <li key={c.phone + c.name}>
                <a href={`tel:${intl(c.phone)}`} className="flex items-center justify-between rounded-2xl border border-mist-200 px-4 py-3 font-medium">
                  <bdi>{c.name}</bdi><span className="flex items-center gap-2 text-lake-700" dir="ltr"><Phone size={16} />{intl(c.phone)}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-500">{t("No contacts saved on this device. Add them in your profile while you are online.")}</p>
        )}
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="font-display text-xl font-semibold">{t("Message to send for help")}</h2>
        <p data-testid="sos-text" dir="auto" className="rounded-2xl bg-mist-100 p-4 text-sm leading-relaxed">{message}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? t("Copied") : t("Copy message")}</Button>
          {profile?.contacts[0] && (
            <a href={`sms:${intl(profile.contacts[0].phone)}?body=${encodeURIComponent(message)}`}><Button variant="danger">{t("Text {{name}}", { name: profile.contacts[0].name })}</Button></a>
          )}
        </div>
        <p className="flex items-start gap-2 text-sm text-ink-500">
          <MapPinOff size={16} className="mt-0.5 shrink-0" />
          {loc ? t("Location saved {{at}}. This is where you were, not live GPS.", { at: when(loc.at) }) : t("No location was saved. Turn on a live trip while online to keep one.")}
        </p>
        <p className="text-sm text-ink-500">{t("Sending a text needs mobile signal. Safar cannot send an alert without one.")}</p>
      </Card>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">{t("Saved trips")}</h2>
        {ready && !trips.length && (
          <EmptyState icon={<WifiOff size={28} />} title={t("No trips saved yet")} text={t("Open a trip while you are online and it is saved on this device.")} />
        )}
        {trips.map(({ trip, saved_at }) => (
          <Card key={trip.id} className="p-5">
            <button className="flex w-full items-start justify-between gap-3 text-start" onClick={() => setOpen(open === trip.id ? null : trip.id)} aria-expanded={open === trip.id}>
              <span><span dir="auto" className="block font-display text-lg font-semibold">{trip.title}</span><span className="text-sm text-ink-500">{t("Saved {{at}}", { at: when(saved_at) })}</span></span>
            </button>
            {open === trip.id && (
              <div className="mt-4 space-y-4">
                {trip.itinerary.map((d) => (
                  <div key={d.day}>
                    <div className="text-sm font-semibold text-lake-700">{t("Day {{n}}", { n: d.day })} · <bdi>{d.date}</bdi></div>
                    <ol className="mt-1 space-y-1">
                      {d.stops.map((s) => (
                        <li key={s.place_id + s.start_time} className="flex gap-3 text-sm">
                          <span className="w-12 shrink-0 text-ink-500" dir="ltr">{s.start_time}</span><bdi className="font-medium">{s.name}</bdi>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </Card>
        ))}
      </section>

      <Card className="p-5">
        <h2 className="font-display text-xl font-semibold">{t("What does not work offline")}</h2>
        <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-ink-600">
          <li>{t("Maps. Map tiles are not saved.")}</li>
          <li>{t("Changing a trip, planning, the AI guide, weather, route and group updates.")}</li>
          <li>{t("Sending an alert to your contacts. Use the call and text buttons above.")}</li>
          <li>{t("Live location. Only the last saved position is shown.")}</li>
        </ul>
      </Card>
    </div>
  );
}
