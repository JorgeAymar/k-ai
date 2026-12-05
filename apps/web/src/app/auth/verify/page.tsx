import { verifyLogin } from "./actions";
import { TzInput } from "@/components/tz-input";

export default async function Verify({ searchParams }: PageProps<"/auth/verify">) {
  const { token } = await searchParams;
  return (
    <main className="flex min-h-dvh flex-col justify-center gap-6 px-6">
      <div>
        <p className="font-display text-3xl font-extrabold text-primary">K-AI</p>
        <h1 className="mt-2 font-display text-2xl font-bold">Confirma tu acceso</h1>
        <p className="mt-1 text-ink-muted">Toca el botón para entrar en este dispositivo.</p>
      </div>
      <form action={verifyLogin}>
        <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
        <TzInput />
        <button className="btn-primary w-full">Entrar a K-AI</button>
      </form>
    </main>
  );
}
