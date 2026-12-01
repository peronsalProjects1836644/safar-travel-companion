import { ArrowLeft, Check, Copy, Link2, Plus, ThumbsUp, Trash2, Users, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, api } from "@/api/client";
import { useGroup, useGroupMutation, usePlaces } from "@/api/hooks";
import type { Group } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useToast } from "@/components/Toast";
import { Button, Card, EmptyState, Input, Sheet, Skeleton, Tag } from "@/components/ui";
import { dateRange } from "@/lib/format";

function Suggest({ group, open, onClose }: { group: Group; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [q, setQ] = useState("");
  const places = usePlaces({ destination: group.destination, q, limit: 12 });
  const taken = new Set(group.suggestions.filter((s) => s.status !== "rejected").map((s) => s.place_id));
  const add = useGroupMutation(group.id, (place_id: string) => api<Group>(`/groups/${group.id}/suggestions`, { method: "POST", body: { place_id } }));
  return (
    <Sheet open={open} onClose={onClose} title="Suggest a place">
      <Input placeholder={t("Search places")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("Search places")} />
      <ul className="mt-3 space-y-2">
        {places.data?.items.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 rounded-2xl border border-mist-200 px-4 py-2.5">
            <bdi className="text-sm font-medium">{p.name}</bdi>
            <Button size="sm" variant="outline" disabled={taken.has(p.id)} loading={add.isPending && add.variables === p.id}
              onClick={() => add.mutate(p.id, { onError: (e) => toast(e instanceof ApiError ? e.message : t("Something went wrong. Please try again."), "error") })}>
              {taken.has(p.id) ? t("Suggested") : t("Suggest")}
            </Button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export default function GroupDetail() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const q = useGroup(id);
  const g = q.data;
  const [suggest, setSuggest] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [hours, setHours] = useState(72);
  const [deciding, setDeciding] = useState<string | null>(null);

  const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : t("Something went wrong. Please try again."), "error");
  const vote = useGroupMutation(id, (v: { sid: string; vote: boolean }) => api<Group>(`/groups/${id}/suggestions/${v.sid}/vote`, { method: "PUT", body: { vote: v.vote } }));
  const approve = useGroupMutation(id, (v: { sid: string; day: number }) => api<Group>(`/groups/${id}/suggestions/${v.sid}/approve`, { method: "POST", body: { day: v.day } }));
  const reject = useGroupMutation(id, (sid: string) => api<Group>(`/groups/${id}/suggestions/${sid}/reject`, { method: "POST" }));
  const kick = useGroupMutation(id, (mid: string) => api<Group>(`/groups/${id}/members/${mid}`, { method: "DELETE" }));

  if (q.isError) return <EmptyState icon={<Users size={28} />} title={t("Group not found")} text={(q.error as ApiError).message} action={<Link to="/groups"><Button>{t("Group trips")}</Button></Link>} />;
  if (!g) return <div className="mx-auto max-w-5xl space-y-4 px-4 py-8"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-64 rounded-card" /></div>;

  const owner = g.me === "owner";
  const makeLink = async () => {
    try {
      const r = await api<{ token: string; expires_at: string }>(`/groups/${id}/invites`, { method: "POST", body: { hours } });
      setLink(`${location.origin}/join/${r.token}`);
      await q.refetch();
    } catch (e) { fail(e); }
  };
  const revoke = async () => { try { await api(`/groups/${id}/invites`, { method: "DELETE" }); setLink(null); await q.refetch(); } catch (e) { fail(e); } };
  const copy = async () => { try { await navigator.clipboard.writeText(link ?? ""); toast(t("Link copied")); } catch { /* link is visible to copy by hand */ } };
  const leave = async () => { try { await api(`/groups/${id}/leave`, { method: "POST" }); nav("/groups"); } catch (e) { fail(e); } };
  const remove = async () => { try { await api(`/groups/${id}`, { method: "DELETE" }); nav("/groups"); } catch (e) { fail(e); } };

  const pending = g.suggestions.filter((s) => s.status === "pending").sort((a, b) => b.votes - a.votes);
  const wa = link ? `https://wa.me/?text=${encodeURIComponent(t("Join our trip {{name}} on Safar: {{link}}", { name: g.name, link }))}` : "";

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-8 md:py-8">
      <Link to="/groups" className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-mist-100"><ArrowLeft size={18} className="rtl:rotate-180" /> {t("Group trips")}</Link>
      <header>
        <h1 dir="auto" className="font-display text-3xl font-semibold md:text-4xl">{g.name}</h1>
        <p className="mt-1 text-ink-600"><bdi>{g.destination}</bdi> · {dateRange(g.start_date, g.days)} · {t("Organiser: {{name}}", { name: g.owner_name })}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">{t("Suggestions")}</h2>
              <Button size="sm" variant="outline" onClick={() => setSuggest(true)}><Plus size={16} /> {t("Suggest a place")}</Button>
            </div>
            {!pending.length && <p className="rounded-2xl bg-mist-100 p-4 text-sm text-ink-600">{t("Nothing waiting for a decision. Suggest a place to start.")}</p>}
            {pending.map((s) => (
              <Card key={s.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0"><bdi className="font-semibold">{s.name}</bdi><div className="text-xs text-ink-500">{t("Suggested by {{name}}", { name: s.by_name })}</div></div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant={s.voted ? "soft" : "outline"} aria-pressed={s.voted} onClick={() => vote.mutate({ sid: s.id, vote: !s.voted }, { onError: fail })}><ThumbsUp size={15} /> {s.votes}</Button>
                    {owner && <Button size="sm" onClick={() => setDeciding(deciding === s.id ? null : s.id)}><Check size={15} /> {t("Approve")}</Button>}
                    {owner && <Button size="sm" variant="ghost" aria-label={t("Reject")} onClick={() => reject.mutate(s.id, { onError: fail })}><X size={16} /></Button>}
                  </div>
                </div>
                {owner && deciding === s.id && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-mist-200 pt-3 text-sm">
                    <span>{t("Add to day")}</span>
                    {g.itinerary.map((d) => (
                      <Button key={d.day} size="sm" variant="outline" onClick={() => approve.mutate({ sid: s.id, day: d.day }, { onSuccess: () => setDeciding(null), onError: fail })}>{d.day}</Button>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-xl font-semibold">{t("Group itinerary")}</h2>
            {g.itinerary.map((d) => (
              <Card key={d.day} className="p-4">
                <div className="text-sm font-semibold text-lake-700">{t("Day {{n}}", { n: d.day })} · <bdi>{d.date}</bdi></div>
                {d.stops.length ? <ol className="mt-1 list-decimal space-y-0.5 ps-5 text-sm">{d.stops.map((s) => <li key={s.place_id}><bdi>{s.name}</bdi></li>)}</ol>
                  : <p className="mt-1 text-sm text-ink-500">{t("No approved places yet.")}</p>}
              </Card>
            ))}
            <p className="text-xs text-ink-500">{t("This is the shared list. To get times and routes, plan a trip to the same destination.")}</p>
          </section>
        </div>

        <aside className="space-y-4">
          <Card className="p-4">
            <h2 className="font-display text-lg font-semibold">{t("Members ({{n}}/{{max}})", { n: g.members.length, max: g.max_members })}</h2>
            <ul className="mt-2 space-y-1.5">
              {g.members.map((m) => (
                <li key={m.user_id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate"><bdi>{m.name}</bdi>{m.user_id === user?.id && ` (${t("you")})`}</span>
                  {m.role === "owner" ? <Tag tone="apricot">{t("Organiser")}</Tag>
                    : owner && <button aria-label={t("Remove {{name}}", { name: m.name })} onClick={() => kick.mutate(m.user_id, { onError: fail })} className="grid size-7 place-items-center rounded-full text-ink-500 hover:bg-sos-100 hover:text-sos-600"><X size={15} /></button>}
                </li>
              ))}
            </ul>
          </Card>

          {owner && (
            <Card className="space-y-3 p-4">
              <h2 className="font-display text-lg font-semibold">{t("Invite friends")}</h2>
              <label className="flex items-center gap-2 text-sm">{t("Link works for")}
                <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="rounded-xl border border-mist-300 bg-white px-2 py-1">
                  <option value={24}>{t("24 hours")}</option><option value={72}>{t("3 days")}</option><option value={168}>{t("7 days")}</option>
                </select>
              </label>
              <Button size="sm" onClick={makeLink}><Link2 size={16} /> {g.invite?.active ? t("Make a new link") : t("Create invite link")}</Button>
              {link && (
                <div className="space-y-2">
                  <p dir="ltr" className="break-all rounded-xl bg-mist-100 p-2 text-xs" data-testid="invite-link">{link}</p>
                  <div className="flex gap-2"><Button size="sm" variant="outline" onClick={copy}><Copy size={15} /> {t("Copy")}</Button><a href={wa} target="_blank" rel="noreferrer"><Button size="sm" variant="outline">WhatsApp</Button></a></div>
                  <p className="text-xs text-ink-500">{t("Anyone with this link can join until it expires. Share it only with people you trust.")}</p>
                </div>
              )}
              {g.invite?.active && !link && <p className="text-xs text-ink-500">{t("A link is active. For safety it is shown only when created. Make a new link to see one again.")}</p>}
              {g.invite?.active && <Button size="sm" variant="ghost" onClick={revoke}>{t("Turn off invite links")}</Button>}
            </Card>
          )}

          <div className="flex flex-wrap gap-2">
            {owner ? <Button variant="danger" size="sm" onClick={remove}><Trash2 size={15} /> {t("Delete group")}</Button> : <Button variant="outline" size="sm" onClick={leave}>{t("Leave group")}</Button>}
          </div>
        </aside>
      </div>
      <Suggest group={g} open={suggest} onClose={() => setSuggest(false)} />
    </div>
  );
}
