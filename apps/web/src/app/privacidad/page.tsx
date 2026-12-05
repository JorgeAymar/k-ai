import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "Política de privacidad · K-AI" };

export default function Politica() {
  return (
    <main className="space-y-5 px-6 pb-10 pt-[max(env(safe-area-inset-top),1.25rem)] text-[15px] leading-relaxed">
      <header className="flex items-center gap-2">
        <Link href="/" aria-label="Atrás" className="-ml-2 grid size-10 place-items-center"><ArrowLeft /></Link>
        <h1 className="font-display text-xl font-bold">Política de privacidad</h1>
      </header>
      <p className="text-sm text-ink-muted">Versión 1.1 · diciembre 2026</p>
      <Sec t="Qué guardamos">Tu correo, nombre (si lo agregas), zona horaria, año de nacimiento, sexo, altura, pesos, objetivo, comidas (alimentos, gramos, calorías, fecha y hora) y, si lo eliges, las fotos de tus comidas.</Sec>
      <Sec t="Para qué">Solo para calcular tu meta diaria y mostrarte tu historial y progreso. No vendemos ni compartimos tus datos, y no hay publicidad.</Sec>
      <Sec t="Inteligencia artificial">Para reconocer los alimentos, la foto (sin metadatos ni ubicación) o el texto que dictas se envía a un modelo de IA a través de nuestro servidor de IA, que usa el servicio en la nube de Ollama. Solo se envía la imagen o el texto: nunca tu nombre, correo ni otros datos tuyos, y no se usa para publicidad. Las calorías no las inventa la IA: se calculan con bases de datos de nutrición. Para calcular nutrientes solo consultamos el nombre genérico del alimento (por ejemplo, “arroz blanco”) en bases de datos públicas, nunca datos tuyos.</Sec>
      <Sec t="Fotos">Al subirlas se eliminan los metadatos (incluida la ubicación GPS). Se guardan en almacenamiento privado y solo tú puedes verlas. Tú eliges si se borran al guardar la comida, a los 30 días o nunca.</Sec>
      <Sec t="Seguridad">Acceso solo por invitación y enlace de un solo uso a tu correo, sin contraseñas. Conexión cifrada, aislamiento de datos por usuario en la base de datos y copias de seguridad cifradas.</Sec>
      <Sec t="Tus derechos">Puedes exportar todos tus datos o borrar tu cuenta en cualquier momento desde Perfil → Privacidad y datos. El borrado es definitivo; las copias de seguridad se rotan en 30 días.</Sec>
      <Sec t="Salud">K-AI no es un dispositivo médico ni sustituye el consejo de un profesional. Es solo para mayores de 18 años.</Sec>
    </main>
  );
}

function Sec({ t, children }: { t: string; children: React.ReactNode }) {
  return <section><h2 className="mb-1 font-display text-base font-bold">{t}</h2><p className="text-ink-muted">{children}</p></section>;
}
