import { verifyLogin } from "./actions";
import { TzInput } from "@/components/tz-input";
import { getI18n } from "@/i18n/server";

export default async function Verify({ searchParams }: PageProps<"/auth/verify">) {
  const { token, p } = await searchParams;
  const { t } = await getI18n();
  const v = t.auth.verify;
  return (
    <main className="flex min-h-dvh flex-col justify-center gap-6 px-6">
      <div>
        <p className="font-display text-3xl font-extrabold text-primary-strong">K-AI</p>
        <h1 className="mt-2 font-display text-2xl font-bold">{v.title}</h1>
        <p className="mt-1 text-ink-muted">{v.subtitle}</p>
      </div>
      <form action={verifyLogin}>
        <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
        {p === "reset" && <input type="hidden" name="p" value="reset" />}
        <TzInput />
        <button className="btn-primary w-full">{v.button}</button>
      </form>
    </main>
  );
}
