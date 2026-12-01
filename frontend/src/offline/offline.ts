import { useEffect, useState } from "react";
import type { Trip, User } from "@/api/types";
import { kv } from "./store";

export type SavedTrip = { saved_at: string; trip: Trip };
export type SavedProfile = { saved_at: string; name: string; contacts: { name: string; phone: string }[] };
export type SavedLocation = { lat: number; lng: number; at: string };

export const useOnline = () => {
  const [on, setOn] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);
  return on;
};

const now = () => new Date().toISOString();

export const saveTrip = (trip: Trip) => kv.set(`trip:${trip.id}`, { saved_at: now(), trip } satisfies SavedTrip);
export const saveProfile = (u: User) => kv.set("profile", { saved_at: now(), name: u.name, contacts: u.emergency_contacts.map((c) => ({ name: c.name, phone: c.phone })) } satisfies SavedProfile);
export const loadProfile = () => kv.get<SavedProfile>("profile");
export const loadTrip = (id: string) => kv.get<SavedTrip>(`trip:${id}`);
export async function loadTrips(): Promise<SavedTrip[]> {
  const keys = (await kv.keys()).filter((k) => k.startsWith("trip:"));
  const rows = await Promise.all(keys.map((k) => kv.get<SavedTrip>(k)));
  return rows.filter((r): r is SavedTrip => !!r).sort((a, b) => a.trip.start_date.localeCompare(b.trip.start_date));
}
export const forgetTrip = (id: string) => kv.del(`trip:${id}`);

let lastLoc = 0;
export function saveLocation(lat: number, lng: number) {
  if (Date.now() - lastLoc < 30_000) return; // a last known position, not a track
  lastLoc = Date.now();
  void kv.set("location", { lat, lng, at: now() } satisfies SavedLocation);
}
export const loadLocation = () => kv.get<SavedLocation>("location");
/** Signing out removes everything kept on this device. */
export const clearOffline = () => kv.clear();

/** Load the screens that work offline now, so the service worker has them cached. */
export function warmShell() {
  void Promise.allSettled([import("@/pages/Offline"), import("@/pages/TripDetail"), import("@/pages/Trips"), import("@/pages/Safety"), import("@/pages/Profile")]);
}
