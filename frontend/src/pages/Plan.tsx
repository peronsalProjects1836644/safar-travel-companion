import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "@/api/client";
import { useAiStatus, useDestinations, useMeta, usePlaces, usePlanTrip } from "@/api/hooks";
import type { BudgetLevel, Category, Pace } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { ContourArt, PlaceImage } from "@/components/Art";
import { Button, Chip, ErrorNote, Field, Input, Segmented, Stepper, inputClass } from "@/components/ui";
import { CATEGORY, categoryOf } from "@/lib/categories";
import { addDaysIso, dateRange, isoToday } from "@/lib/format";
import { cn } from "@/lib/cn";

const STEPS = ["Where and when", "Who and budget", "What you enjoy", "Review"];
const DRAFT = "safar.plan-draft";
type Draft = Partial<{ destination: string; start: string; days: number; travelers: number; budgetLevel: BudgetLevel; total: string; interests: Category[]; pace: Pace; notes: string }>;
function readDraft(): Draft {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT) ?? "{}");
  } catch {
    return {};
  }
}
const WAIT_MESSAGES = ["Choosing places that fit your interests", "Ordering stops to keep travel short", "Fitting visits into each day", "Estimating your budget"];

/** Shown while a plan is built: the stage messages stay, and photos of the place fade in one by one. */
function BuildingScreen({ destination, message }: { destination: string; message: string }) {
  const { t } = useTranslation();
  const photos = usePlaces({ destination, limit: 8 });
  const shown = (photos.data?.items ?? []).filter((p) => p.image_url).slice(0, 6);
  return (
    <div className="fixed inset-0 z-[95] grid place-items-center overflow-y-auto bg-ink-900 px-6 py-10 text-center text-white" role="status">
      <div className="absolute inset-0 opacity-50"><ContourArt seed="loading" category="lakes" lines={14} className="mix-blend-soft-light" /></div>
      <div className="relative w-full max-w-md">
        <Loader2 size={40} className="mx-auto mb-5 animate-spin text-apricot-500" />
        <h2 className="font-display text-3xl font-semibold">{t("Building your {{place}} plan", { place: destination })}</h2>
        <p className="mt-3 min-h-6 text-lake-300" aria-live="polite">{message}...</p>
        {shown.length > 0 && (
          <div className="mx-auto mt-7 grid grid-cols-3 gap-2" aria-hidden>
            {shown.map((p, i) => (
              <div key={p.id} className="reveal overflow-hidden rounded-2xl shadow-float" style={{ animationDelay: `${0.6 + i * 1.1}s` }}>
                <PlaceImage src={p.image_url} name={p.name} category={p.category} className="aspect-[4/3]" iconSize={20} />
              </div>
            ))}
          </div>
        )}
        <p className="mt-7 text-sm text-white/60">{t("This can take up to half a minute.")}</p>
      </div>
    </div>
  );
}

export default function Plan() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { user } = useAuth();
  const meta = useMeta();
  const dest = useDestinations();
  const plan = usePlanTrip();
  const aiStatus = useAiStatus(!!user).data;
  const aiOn = (aiStatus?.planner_available ?? aiStatus?.available) === true;
  const limits = meta.data?.limits ?? { max_days: 7, max_travelers: 20, max_interests: 6, max_emergency_contacts: 5 };

  const draft = useMemo(readDraft, []);
  const [step, setStep] = useState(0);
  const prevStep = useRef(0);
  const dir = step >= prevStep.current ? "fwd" : "back";
  useEffect(() => { prevStep.current = step; }, [step]);
  const [destination, setDestination] = useState(sp.get("destination") ?? draft.destination ?? "");
  const [start, setStart] = useState(draft.start && draft.start >= isoToday() ? draft.start : addDaysIso(isoToday(), 7));
  const [days, setDays] = useState(draft.days ?? 3);
  const [travelers, setTravelers] = useState(draft.travelers ?? 2);
  const [budgetLevel, setBudgetLevel] = useState<BudgetLevel>(draft.budgetLevel ?? user?.preferences.budget_level ?? "mid");
  const [total, setTotal] = useState(draft.total ?? "");
  const [interests, setInterests] = useState<Category[]>(draft.interests ?? user?.preferences.interests ?? []);
  const [pace, setPace] = useState<Pace>(draft.pace ?? user?.preferences.pace ?? "balanced");
  const [notes, setNotes] = useState(draft.notes ?? "");
  const [msg, setMsg] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT, JSON.stringify({ destination, start, days, travelers, budgetLevel, total, interests, pace, notes }));
    } catch {
      /* storage unavailable: the entries just are not kept across a reload */
    }
  }, [destination, start, days, travelers, budgetLevel, total, interests, pace, notes]);

  useEffect(() => {
    if (!plan.isPending) return;
    const iv = setInterval(() => setMsg((m) => (m + 1) % WAIT_MESSAGES.length), 2600);
    return () => clearInterval(iv);
  }, [plan.isPending]);

  const totalNum = total ? Number(total.replace(/[^\d]/g, "")) : undefined;
  const stepError = useMemo(() => {
    if (step === 0 || step === 3) {
      if (!destination) return t("Choose a destination.");
      if (!start || start < addDaysIso(isoToday(), -1)) return t("Pick a start date that is not in the past.");
    }
    if ((step === 1 || step === 3) && totalNum !== undefined && totalNum < 1000) return t("Enter a budget of at least Rs 1,000, or leave it empty.");
    if ((step === 2 || step === 3) && interests.length === 0) return t("Pick at least one interest.");
    return null;
  }, [step, destination, start, totalNum, interests, t]);

  const toggle = (c: Category) =>
    setInterests((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : cur.length >= limits.max_interests ? cur : [...cur, c]));

  const next = () => (stepError ? setError(stepError) : (setError(null), setStep((s) => s + 1)));
  const submit = async () => {
    if (stepError) return setError(stepError);
    setError(null);
    try {
      const trip = await plan.mutateAsync({
        destination, start_date: start, days, travelers, budget_level: budgetLevel, interests, pace,
        notes: notes.trim() || null, budget_total_pkr: totalNum ?? null,
      });
      try {
        sessionStorage.removeItem(DRAFT);
      } catch {
        /* nothing to clear */
      }
      nav(`/trips/${trip.id}`, { state: { notice: trip.notice ?? null, fresh: true } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not create the plan. Please try again."));
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-8 md:py-12">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold md:text-4xl">{t("Plan a trip")}</h1>
        <ol className="mt-5 flex items-center gap-2" aria-label={t("Progress")}>
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2" aria-current={i === step ? "step" : undefined}>
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors duration-300", i < step ? "bg-lake-600 text-white" : i === step ? "bg-ink-900 text-white" : "bg-mist-200 text-ink-500")}>
                {i < step ? <Check size={14} /> : i + 1}
              </span>
              <span className={cn("hidden text-sm font-semibold sm:block", i === step ? "text-ink-900" : "text-ink-400")}>{t(s)}</span>
              {i < STEPS.length - 1 && <span className="h-0.5 flex-1 overflow-hidden rounded bg-mist-200"><span className="block h-full origin-left bg-lake-600 transition-transform duration-500 ease-out rtl:origin-right" style={{ transform: `scaleX(${i < step ? 1 : 0})` }} /></span>}
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm font-semibold text-ink-500 sm:hidden">{t(STEPS[step])}</p>
      </div>

      <div className="rounded-[1.75rem] border border-mist-200/70 bg-white p-5 shadow-soft md:p-8">
        <div key={step} className={dir === "fwd" ? "step-fwd" : "step-back"}>
        {step === 0 && (
          <div className="space-y-7">
            <fieldset>
              <legend className="mb-3 text-sm font-semibold text-ink-700">{t("Destination")}</legend>
              <div className="flex flex-wrap gap-2">
                {dest.isLoading && <span className="text-ink-500">{t("Loading destinations...")}</span>}
                {dest.data?.map((d) => <Chip key={d.name} active={destination === d.name} onClick={() => setDestination(d.name)}>{d.name}<span className={cn("text-xs", destination === d.name ? "text-mist-200" : "text-ink-400")}>{d.count}</span></Chip>)}
              </div>
              {dest.isError && <ErrorNote message="Destinations could not be loaded. Check that the server is running." onRetry={() => dest.refetch()} />}
            </fieldset>
            <div className="grid gap-6 sm:grid-cols-2">
              <Field label="Start date">{(id) => <Input id={id} type="date" value={start} min={addDaysIso(isoToday(), -1)} onChange={(e) => setStart(e.target.value)} />}</Field>
              <div>
                <div className="mb-1.5 text-sm font-semibold text-ink-700">{t("Days")}</div>
                <Stepper label="days" value={days} onChange={setDays} min={1} max={limits.max_days} />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-7">
            <div>
              <div className="mb-1.5 text-sm font-semibold text-ink-700">{t("Travelers")}</div>
              <Stepper label="travelers" value={travelers} onChange={setTravelers} min={1} max={limits.max_travelers} />
            </div>
            <div>
              <div className="mb-2 text-sm font-semibold text-ink-700">{t("Comfort level")}</div>
              <Segmented value={budgetLevel} onChange={setBudgetLevel} options={[
                { value: "budget", label: "Lean", sub: "Hostels, local food" },
                { value: "mid", label: "Comfortable", sub: "Mid-range hotels" },
                { value: "premium", label: "Treat yourself", sub: "Best stays and meals" },
              ]} />
            </div>
            <Field label="Total budget in rupees (optional)" hint="If you add one, the plan tells you whether the estimate fits.">
              {(id) => <Input id={id} inputMode="numeric" placeholder={t("For example 150000")} value={total} onChange={(e) => setTotal(e.target.value.replace(/[^\d,]/g, ""))} />}
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-7">
            <fieldset>
              <legend className="mb-1 text-sm font-semibold text-ink-700">{t("Interests")}</legend>
              <p className="mb-3 text-sm text-ink-500">{t("Pick up to {{max}}. {{n}}/{{max}} chosen.", { max: limits.max_interests, n: interests.length })}</p>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CATEGORY) as Category[]).map((c) => {
                  const info = categoryOf(c);
                  return <Chip key={c} active={interests.includes(c)} onClick={() => toggle(c)}><info.icon size={16} /> {info.label}</Chip>;
                })}
              </div>
            </fieldset>
            <div>
              <div className="mb-2 text-sm font-semibold text-ink-700">{t("Pace")}</div>
              <Segmented value={pace} onChange={setPace} options={[
                { value: "relaxed", label: "Relaxed", sub: "Fewer stops, more time" },
                { value: "balanced", label: "Balanced", sub: "A steady day" },
                { value: "packed", label: "Packed", sub: "See as much as possible" },
              ]} />
            </div>
            <Field label="Describe your trip (optional)" hint={aiOn ? "Safar's AI reads this and shapes your plan around it. For example: travelling with young children, or no long hikes." : "For example: travelling with young children, or no long hikes. This is used when AI planning is switched on, and the standard planner ignores it."}>
              {(id) => <textarea id={id} value={notes} maxLength={200} onChange={(e) => setNotes(e.target.value)} rows={2} className={cn(inputClass, "h-auto py-3")} />}
            </Field>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <p className="text-ink-500">{t("Check your choices. Use Edit to change anything, nothing you entered is lost.")}</p>
            <dl className="divide-y divide-mist-200 rounded-2xl border border-mist-200">
              {[
                { label: t("Destination"), value: destination, go: 0 },
                { label: t("Dates"), value: `${dateRange(start, days)} (${days} ${t(days === 1 ? "day" : "days")})`, go: 0 },
                { label: t("Travelers"), value: String(travelers), go: 1 },
                { label: t("Comfort"), value: t({ budget: "Lean", mid: "Comfortable", premium: "Treat yourself" }[budgetLevel]), go: 1 },
                { label: t("Budget"), value: totalNum ? t("Rs {{n}}", { n: totalNum.toLocaleString("en-PK") }) : t("No limit set"), go: 1 },
                { label: t("Interests"), value: interests.map((c) => categoryOf(c).label).join(", ") || t("None chosen"), go: 2 },
                { label: t("Pace"), value: t({ relaxed: "Relaxed", balanced: "Balanced", packed: "Packed" }[pace]), go: 2 },
                ...(notes.trim() ? [{ label: t("Notes"), value: notes.trim(), go: 2 }] : []),
              ].map((r) => (
                <div key={r.label} className="flex items-start gap-4 px-4 py-3">
                  <dt className="w-24 shrink-0 text-sm font-semibold text-ink-500">{r.label}</dt>
                  <dd className="min-w-0 flex-1 break-words font-medium">{r.value}</dd>
                  <button type="button" onClick={() => { setError(null); setStep(r.go); }} className="text-sm font-semibold text-lake-700 hover:underline">{t("Edit")}</button>
                </div>
              ))}
            </dl>
            <p className="text-sm text-ink-500">{t("Costs in the plan are estimates, not live prices.")}</p>
          </div>
        )}

        </div>

        {error && <div className="mt-6"><ErrorNote message={error} /></div>}

        <div className="mt-8 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => { setError(null); setStep((s) => s - 1); }} className={step === 0 ? "invisible" : ""}><ArrowLeft size={18} className="rtl:rotate-180" /> {t("Back")}</Button>
          {step < STEPS.length - 1 ? (
            <Button size="lg" onClick={next}>{t("Continue")} <ArrowRight size={18} className="rtl:rotate-180" /></Button>
          ) : (
            <Button size="lg" variant="accent" onClick={submit} loading={plan.isPending}><Sparkles size={18} /> {t("Create my plan")}</Button>
          )}
        </div>
      </div>

      {plan.isPending && <BuildingScreen destination={destination} message={t(WAIT_MESSAGES[msg])} />}
    </div>
  );
}
