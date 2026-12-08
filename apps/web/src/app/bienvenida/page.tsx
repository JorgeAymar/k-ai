import { getI18n } from "@/i18n/server";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import type { ProfileRes } from "@/lib/types";
import { Onboarding, type Draft } from "./onboarding";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.profile.rows.goalTitle} · K-AI` };
}

export default async function Page() {
  const user = await requireUser();
  // Si ya tiene perfil (llega desde Perfil > "Objetivo y datos"), precargamos sus datos y permitimos cancelar.
  const res = await svc<ProfileRes>(user, "profile", "/v1/profile").catch(() => null);
  const p = res?.profile;
  const initial: Draft | undefined = p ? {
    name: user.name ?? undefined,
    sex: p.sex as Draft["sex"],
    birth_year: p.birthYear,
    height_cm: p.heightCm,
    weight_kg: res?.weight?.kg,
    activity: p.activity as Draft["activity"],
    goal: p.goal as Draft["goal"],
    weekly_rate_kg: p.goal === "maintain" ? 0.5 : p.weeklyRateKg || 0.5,
    target_weight_kg: p.targetWeightKg ?? undefined,
  } : undefined;
  return <Onboarding needsConsent={!user.consentAt} initial={initial} cancelHref={p ? "/perfil" : undefined} />;
}
