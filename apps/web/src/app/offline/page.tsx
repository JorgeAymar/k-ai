import { WifiOff } from "lucide-react";

export default function Offline() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-8 text-center">
      <WifiOff size={40} className="text-primary" />
      <h1 className="font-display text-2xl font-bold">Sin conexión</h1>
      <p className="text-ink-muted">K-AI necesita internet para analizar tus comidas y mostrar tus datos. Vuelve a intentarlo cuando tengas señal.</p>
      <a href="/" className="btn-primary mt-2">Reintentar</a>
    </main>
  );
}
