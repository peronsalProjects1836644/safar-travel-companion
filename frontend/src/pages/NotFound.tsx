import { Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, EmptyState } from "@/components/ui";

export default function NotFound() {
  const { t } = useTranslation();
  return <EmptyState icon={<Compass size={28} />} title="This page does not exist" text="The link may be old or mistyped." action={<Link to="/"><Button>{t("Go home")}</Button></Link>} />;
}
