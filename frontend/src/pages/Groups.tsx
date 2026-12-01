import { Plus, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { ApiError } from "@/api/client";
import { useCreateGroup, useDestinations, useGroups } from "@/api/hooks";
import { useToast } from "@/components/Toast";
import { Button, Card, EmptyState, ErrorNote, Field, Input, PageTitle, Sheet, Skeleton, Tag, inputClass } from "@/components/ui";
import { addDaysIso, dateRange, isoToday } from "@/lib/format";

export default function Groups() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const toast = useToast();
  const groups = useGroups();
  const dests = useDestinations();
  const create = useCreateGroup();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [dest, setDest] = useState("");
  const [start, setStart] = useState(addDaysIso(isoToday(), 14));
  const [days, setDays] = useState(3);

  const submit = async () => {
    if (!name.trim() || !dest) return toast(t("Enter a group name and pick a destination."), "error");
    try {
      const g = await create.mutateAsync({ name: name.trim(), destination: dest, start_date: start, days });
      nav(`/groups/${g.id}`);
    } catch (e) { toast(e instanceof ApiError ? e.message : t("Something went wrong. Please try again."), "error"); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 md:px-8">
      <PageTitle title={t("Group trips")} sub={t("Plan together. Friends suggest places, everyone votes, the organiser decides.")} right={<Button onClick={() => setOpen(true)}><Plus size={18} /> {t("New group")}</Button>} />
      {groups.isLoading && <Skeleton className="h-32 rounded-card" />}
      {groups.isError && <ErrorNote message={(groups.error as ApiError).message} onRetry={() => groups.refetch()} />}
      {groups.data && !groups.data.length && (
        <EmptyState icon={<Users size={28} />} title={t("No groups yet")} text={t("Create a group, then share its invite link with friends.")} action={<Button onClick={() => setOpen(true)}>{t("New group")}</Button>} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {groups.data?.map((g) => (
          <Link key={g.id} to={`/groups/${g.id}`}>
            <Card className="h-full p-5 transition hover:shadow-lift">
              <div className="flex items-start justify-between gap-2">
                <h2 dir="auto" className="font-display text-lg font-semibold">{g.name}</h2>
                {g.me === "owner" && <Tag tone="apricot">{t("Organiser")}</Tag>}
              </div>
              <p className="mt-1 text-sm text-ink-600"><bdi>{g.destination}</bdi> · {dateRange(g.start_date, g.days)}</p>
              <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-500"><Users size={15} /> {t("{{n}} members", { n: g.member_count })}</p>
            </Card>
          </Link>
        ))}
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="New group">
        <div className="space-y-4">
          <Field label="Group name">{(id) => <Input id={id} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Destination">{(id) => (
            <select id={id} className={inputClass} value={dest} onChange={(e) => setDest(e.target.value)}>
              <option value="">{t("Choose a destination")}</option>
              {dests.data?.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
            </select>)}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">{(id) => <Input id={id} type="date" value={start} min={addDaysIso(isoToday(), -1)} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="Days">{(id) => <Input id={id} type="number" min={1} max={7} value={days} onChange={(e) => setDays(Math.min(7, Math.max(1, Number(e.target.value) || 1)))} />}</Field>
          </div>
          <Button className="w-full" loading={create.isPending} onClick={submit}>{t("Create group")}</Button>
        </div>
      </Sheet>
    </div>
  );
}
