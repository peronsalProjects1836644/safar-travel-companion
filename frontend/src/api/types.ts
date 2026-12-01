import type { components } from "./schema";

type S = components["schemas"];
export type Place = S["PlaceOut"];
export type PlaceList = S["PlaceList"];
export type Destination = S["DestinationOut"];
export type Trip = S["TripOut"];
export type TripSummary = S["TripSummary"];
export type TripStop = S["TripStop"];
export type DayPlan = S["DayPlan"];
export type User = S["UserOut"];
export type AuthResponse = S["AuthResponse"];
export type PlanRequest = S["PlanRequest"];
export type EmergencyContact = S["EmergencyContact"];
export type Preferences = S["Preferences"];
export type Category = PlanRequest["interests"][number];
export type BudgetLevel = NonNullable<PlanRequest["budget_level"]>;
export type Pace = NonNullable<PlanRequest["pace"]>;

// Endpoints without a response model are typed by hand to match the backend.
export type Meta = {
  categories: Category[];
  budget_levels: BudgetLevel[];
  paces: Pace[];
  seasons: string[];
  limits: { max_days: number; max_travelers: number; max_interests: number; max_emergency_contacts: number };
  emergency_numbers: { label: string; number: string }[];
};

export type Weather = {
  current: { temp_c: number; code: number; label: string; wind_kmh: number; precipitation_mm: number; is_wet: boolean };
  daily: { date: string; code: number; label: string; temp_max_c: number; temp_min_c: number; precip_probability: number; is_wet: boolean }[];
  stale: boolean;
};

export type NearbyHelp = {
  source: "live" | "cache" | "stale" | "unavailable";
  items: { name: string; lat: number; lng: number; phone?: string | null; distance_km: number }[];
  emergency_numbers: { label: string; number: string }[];
  fallback: { destination: string | null; search_url: string; named: { name: string; area: string; maps_url: string }[] };
};

export type Sos = {
  message: string;
  map_url: string;
  contacts: { name: string; phone: string; whatsapp_url: string }[];
  emergency_numbers: { label: string; number: string }[];
};

export type GeocodeHit = { name: string; display_name: string; lat: number; lng: number; type: string | null };

export type Suggestion = {
  place_id: string; name: string; category: string; lat: number; lng: number;
  distance_km: number; eta_min: number; visit_min: number; score: number; reason: string;
};

export type LiveState = {
  type: "state";
  day: number;
  next_stop: {
    index: number; place_id: string; name: string; lat: number; lng: number;
    distance_km: number; eta_min: number; eta_clock: string; planned_start: string;
  } | null;
  arrived: string[];
  delay_min: number | null;
  schedule_updated: boolean;
  at_risk_stops: string[];
  progress: { done: number; total: number };
  day_complete: boolean;
  trip_complete?: boolean;
  throttled?: boolean;
  weather: { label: string; temp_c: number; is_wet: boolean } | null;
  suggestions: Suggestion[];
};

export type ShareView = {
  name: string;
  trip_title: string | null;
  location: { lat: number; lng: number; accuracy_m: number | null; updated_at: string } | null;
  expires_at: string;
};

export type Stats = {
  users: number; trips: number; places: number; active_shares: number; ai_calls_today: number;
  trips_by_source: { ai: number; rules: number };
};

// Risk planner (GET /trips/{id}/risk)
export type RiskStatus = "ok" | "watch" | "warning" | "insufficient";
export type RiskFactor = {
  key: "weather" | "help" | "notices" | "reports";
  label: string; weight: number; status: string; risk: number | null; detail: string;
  source: string | null; fetched_at: string | null; stale: boolean;
};
export type RiskSuggestion = { type: "swap_days" | "indoor"; text: string; with_day: number | null; places: { id: string; name: string; category: string }[] };
export type RiskDay = {
  day: number; date: string; status: RiskStatus; headline: string; score: number | null; coverage: number;
  factors: RiskFactor[]; suggestion: RiskSuggestion | null;
};
export type RiskReport = { trip_id: string; generated_at: string; status: RiskStatus; days: RiskDay[]; weights: Record<string, number>; disclaimer: string };

export type RouteLeg = { from_place_id: string; to_place_id: string; distance_km: number | null; duration_min: number | null; reachable: boolean };
export type RouteStop = { place_id: string; name: string; lat: number; lng: number; locked: boolean };
export type RouteOut = {
  order: string[]; stops: RouteStop[]; legs: RouteLeg[]; total_km: number; total_min: number;
  geometry: [number, number][]; geometry_source: "osrm" | "straight"; source: "osrm" | "estimate"; fetched_at: string;
  algorithm: string | null; unreachable: string[]; current_total_min: number | null; changed: boolean; applied: boolean; note: string;
};
export type RouteIn = { order?: string[]; locked?: string[]; optimize?: boolean; apply?: boolean };

export type GroupMember = { user_id: string; name: string; role: string };
export type GroupSuggestion = { id: string; place_id: string; name: string; category: string; by_name: string; votes: number; voted: boolean; status: "pending" | "approved" | "rejected"; day: number | null };
export type GroupDay = { day: number; date: string; stops: { place_id: string; name: string; category: string }[] };
export type Group = {
  id: string; name: string; destination: string; start_date: string; days: number; me: string; owner_name: string;
  members: GroupMember[]; suggestions: GroupSuggestion[]; itinerary: GroupDay[];
  invite: { active: boolean; expires_at: string | null } | null; max_members: number; updated_at: string;
};
export type GroupSummary = { id: string; name: string; destination: string; start_date: string; days: number; me: string; member_count: number };
export type InvitePreview = { group_name: string; destination: string; owner_name: string; member_count: number; already_member: boolean; group_id: string | null };
