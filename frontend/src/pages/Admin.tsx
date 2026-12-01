import { Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import { createNotice, deleteNotice, deletePlace, savePlace, useAdminNotices, useAdminUsers, useDestinations, usePlaces, useSetDisabled, useStats, type NoticeInput } from "@/api/hooks";
import type { Place } from "@/api/types";
import { useToast } from "@/components/Toast";
import { Button, Card, ErrorNote, Field, Input, PageTitle, Sheet, Skeleton, Tag, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";

function EditPlace({ place, onClose }: { place: Place; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState({ description: place.description, image_url: place.image_url ?? "", advisory: place.advisory ?? "", price_level: place.price_level, avg_visit_minutes: place.avg_visit_minutes, verified: place.verified });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { id: _id, distance_km: _d, ...rest } = place; // eslint-disable-line @typescript-eslint/no-unused-vars
      await savePlace(place.id, { ...rest, ...f, image_url: f.image_url.trim() || null, advisory: f.advisory.trim() || null } as never);
      qc.invalidateQueries({ queryKey: ["places"] });
      qc.invalidateQueries({ queryKey: ["place", place.id] });
      toast("Place saved");
      onClose();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not save.", "error");
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} title={place.name} wide>
      <div className="space-y-4">
        <Field label="Description">{(id) => <textarea id={id} rows={3} maxLength={600} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={cn(inputClass, "h-auto py-3")} />}</Field>
        <Field label="Photo address (https://...)">{(id) => <Input id={id} value={f.image_url} onChange={(e) => setF({ ...f, image_url: e.target.value })} />}</Field>
        <Field label="Advisory (shown as a warning)">{(id) => <Input id={id} maxLength={200} value={f.advisory} onChange={(e) => setF({ ...f, advisory: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Cost level (0 free to 3 premium)">{(id) => <Input id={id} type="number" min={0} max={3} value={f.price_level} onChange={(e) => setF({ ...f, price_level: Number(e.target.value) })} />}</Field>
          <Field label="Usual visit (minutes)">{(id) => <Input id={id} type="number" min={15} max={600} value={f.avg_visit_minutes} onChange={(e) => setF({ ...f, avg_visit_minutes: Number(e.target.value) })} />}</Field>
        </div>
        <label className="flex items-center gap-3 font-medium"><input type="checkbox" className="size-5 accent-[var(--color-lake-600)]" checked={f.verified} onChange={(e) => setF({ ...f, verified: e.target.checked })} /> I have checked these details</label>
        <Button size="lg" className="w-full" loading={busy} onClick={save}>Save place</Button>
      </div>
    </Sheet>
  );
}

const EMPTY_NOTICE: NoticeInput = { destination: "", title: "", detail: "", severity: "info", source: "", starts_on: null, ends_on: null };

function Notices() {
  const toast = useToast();
  const qc = useQueryClient();
  const notices = useAdminNotices();
  const dest = useDestinations();
  const [f, setF] = useState<NoticeInput>(EMPTY_NOTICE);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const valid = f.destination && f.title.trim() && f.detail.trim() && f.source.trim().length >= 2;
  const save = async () => {
    setBusy(true);
    try {
      await createNotice({ ...f, title: f.title.trim(), detail: f.detail.trim(), source: f.source.trim() });
      qc.invalidateQueries({ queryKey: ["admin", "notices"] });
      setF(EMPTY_NOTICE);
      toast("Notice saved");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Could not save the notice.", "error");
    }
    setBusy(false);
  };
  return (
    <section>
      <h2 className="mb-1 font-display text-2xl font-semibold">Destination notices</h2>
      <p className="mb-3 text-sm text-ink-500">Optional. Add a dated, sourced notice for a destination, such as a road closure or an official advisory. Only these notices feed the risk panel, and the source is always shown with them.</p>
      <Card className="mb-4 space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Destination">{(id) => (
            <select id={id} value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} className={cn(inputClass, "cursor-pointer")}>
              <option value="">Choose a destination</option>
              {dest.data?.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
            </select>
          )}</Field>
          <Field label="Level">{(id) => (
            <select id={id} value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value as NoticeInput["severity"] })} className={cn(inputClass, "cursor-pointer")}>
              <option value="info">Information</option>
              <option value="caution">Caution</option>
              <option value="warning">Warning</option>
            </select>
          )}</Field>
        </div>
        <Field label="Title (up to 80 characters)">{(id) => <Input id={id} maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Details (up to 300 characters)">{(id) => <textarea id={id} rows={3} maxLength={300} value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} className={cn(inputClass, "h-auto py-3")} />}</Field>
        <Field label="Source, for example a government site or a news page">{(id) => <Input id={id} maxLength={120} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts on (optional)">{(id) => <Input id={id} type="date" value={f.starts_on ?? ""} onChange={(e) => setF({ ...f, starts_on: e.target.value || null })} />}</Field>
          <Field label="Ends on (optional)">{(id) => <Input id={id} type="date" value={f.ends_on ?? ""} onChange={(e) => setF({ ...f, ends_on: e.target.value || null })} />}</Field>
        </div>
        <Button size="lg" loading={busy} disabled={!valid} onClick={save}>Save notice</Button>
      </Card>
      {notices.isError && <ErrorNote message="Could not load notices." onRetry={() => notices.refetch()} />}
      {notices.isLoading && <Skeleton className="h-16 w-full rounded-2xl" />}
      {notices.data && notices.data.length === 0 && <p className="text-sm text-ink-500">No notices yet.</p>}
      {!!notices.data?.length && (
        <Card className="divide-y divide-mist-200 overflow-hidden">
          {notices.data.map((n) => (
            <div key={n.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{n.title}</div>
                <div className="truncate text-sm text-ink-500">{n.destination}, {n.severity}. Source: {n.source}</div>
              </div>
              {confirm === n.id ? (
                <Button size="sm" variant="danger" onClick={async () => { try { await deleteNotice(n.id); qc.invalidateQueries({ queryKey: ["admin", "notices"] }); toast("Notice deleted"); } catch { toast("Could not delete.", "error"); } setConfirm(null); }}>Confirm</Button>
              ) : <button aria-label={`Delete notice ${n.title}`} onClick={() => setConfirm(n.id)} className="grid size-9 place-items-center rounded-full text-ink-400 hover:bg-sos-100 hover:text-sos-600"><Trash2 size={17} /></button>}
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}

export default function Admin() {
  const toast = useToast();
  const qc = useQueryClient();
  const stats = useStats();
  const users = useAdminUsers();
  const setDisabled = useSetDisabled();
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(20);
  const places = usePlaces({ q, limit });
  const [editing, setEditing] = useState<Place | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const s = stats.data;

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-6 md:px-8 md:py-10">
      <PageTitle title="Admin" sub="Usage, accounts and place details." />
      {stats.isError && <ErrorNote message="Could not load statistics." />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[["Users", s?.users], ["Trips", s?.trips], ["Places", s?.places], ["AI calls today", s?.ai_calls_today], ["Live links", s?.active_shares]].map(([k, v]) => (
          <Card key={k as string} className="p-4"><div className="text-sm text-ink-500">{k}</div>{stats.isLoading ? <Skeleton className="mt-1 h-8 w-12" /> : <div className="font-display text-3xl font-semibold tabular-nums">{v ?? 0}</div>}</Card>
        ))}
      </div>
      {s && <p className="-mt-6 text-sm text-ink-500">Trips by planner: {s.trips_by_source.ai} AI, {s.trips_by_source.rules} standard.</p>}

      <section>
        <h2 className="mb-3 font-display text-2xl font-semibold">Places</h2>
        <div className="relative mb-4 max-w-md"><Search size={18} className="absolute start-4 top-1/2 -translate-y-1/2 text-ink-400" /><Input placeholder="Search places" aria-label="Search places" value={q} onChange={(e) => setQ(e.target.value)} className="ps-11" /></div>
        {places.isError && <ErrorNote message="Places could not be loaded." onRetry={() => places.refetch()} />}
        {places.isLoading && <Skeleton className="h-20 w-full rounded-2xl" />}
        {places.data && places.data.items.length === 0 && <p className="text-sm text-ink-500">No places match this search.</p>}
        <Card className="divide-y divide-mist-200 overflow-hidden">
          {places.data?.items.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{p.name}</div><div className="text-sm text-ink-500">{p.destination}, {p.category}</div></div>
              <Tag tone={p.verified ? "lake" : "apricot"}>{p.verified ? "Verified" : "Unchecked"}</Tag>
              {!p.image_url && <Tag>No photo</Tag>}
              <Button size="sm" variant="soft" onClick={() => setEditing(p)}>Edit</Button>
              {confirm === p.id ? (
                <Button size="sm" variant="danger" onClick={async () => { try { await deletePlace(p.id); qc.invalidateQueries({ queryKey: ["places"] }); toast("Place deleted"); } catch { toast("Could not delete.", "error"); } setConfirm(null); }}>Confirm</Button>
              ) : <button aria-label={`Delete ${p.name}`} onClick={() => setConfirm(p.id)} className="grid size-9 place-items-center rounded-full text-ink-400 hover:bg-sos-100 hover:text-sos-600"><Trash2 size={17} /></button>}
            </div>
          ))}
        </Card>
        {places.data && limit < places.data.total && <div className="mt-4 text-center"><Button variant="outline" onClick={() => setLimit((l) => l + 20)}>Show more</Button></div>}
      </section>

      <section>
        <h2 className="mb-3 font-display text-2xl font-semibold">Users</h2>
        {users.isError && <ErrorNote message="Users could not be loaded." onRetry={() => users.refetch()} />}
        {users.isLoading && <Skeleton className="h-20 w-full rounded-2xl" />}
        {users.data && users.data.length === 0 && <p className="text-sm text-ink-500">No users yet.</p>}
        <Card className="divide-y divide-mist-200 overflow-hidden">
          {users.data?.map((u) => (
            <div key={u.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{u.name} {u.role === "admin" && <Tag tone="lake">Admin</Tag>}</div><div className="truncate text-sm text-ink-500">{u.email}</div></div>
              {u.disabled && <Tag tone="sos">Disabled</Tag>}
              {u.role !== "admin" && <Button size="sm" variant={u.disabled ? "soft" : "outline"} onClick={() => setDisabled.mutate({ id: u.id, disabled: !u.disabled }, { onError: () => toast("Could not update the account.", "error") })}>{u.disabled ? "Enable" : "Disable"}</Button>}
            </div>
          ))}
        </Card>
      </section>
      <Notices />
      {editing && <EditPlace place={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
