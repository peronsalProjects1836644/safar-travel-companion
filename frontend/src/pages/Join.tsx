import { Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "@/api/client";
import { useInvitePreview, useJoinGroup } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { useToast } from "@/components/Toast";
import { Button, Card, EmptyState, Skeleton } from "@/components/ui";

export default function Join() {
  const { t } = useTranslation();
  const { token = "" } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const q = useInvitePreview(token);
  const join = useJoinGroup(token);

  if (q.isLoading) return <div className="mx-auto max-w-md px-4 py-12"><Skeleton className="h-48 rounded-card" /></div>;
  if (q.isError) return <EmptyState icon={<Users size={28} />} title={t("This invite does not work")} text={t("The link may have expired or been turned off. Ask the organiser for a new one.")} action={<Link to="/"><Button>{t("Home")}</Button></Link>} />;
  const p = q.data!;
  if (p.already_member && p.group_id) return <Navigate to={`/groups/${p.group_id}`} replace />;
  const go = async () => {
    try { const g = await join.mutateAsync(); nav(`/groups/${g.id}`); }
    catch (e) { toast(e instanceof ApiError ? e.message : t("Something went wrong. Please try again."), "error"); }
  };
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="space-y-4 p-6 text-center">
        <Users className="mx-auto text-lake-700" size={32} />
        <h1 className="font-display text-2xl font-semibold"><bdi>{p.group_name}</bdi></h1>
        <p className="text-ink-600">{t("{{owner}} invited you to plan a trip to {{dest}}. {{n}} members so far.", { owner: p.owner_name, dest: p.destination, n: p.member_count })}</p>
        {user ? <Button className="w-full" size="lg" loading={join.isPending} onClick={go}>{t("Join group")}</Button>
          : <Link to={`/login?next=${encodeURIComponent(`/join/${token}`)}`}><Button className="w-full" size="lg">{t("Sign in to join")}</Button></Link>}
      </Card>
    </div>
  );
}
