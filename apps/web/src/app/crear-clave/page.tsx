import { redirect } from "next/navigation";

/** K-AI ya no usa contraseñas: los enlaces y marcadores antiguos llevan a Perfil (que pide sesión). */
export default function CrearClave() {
  redirect("/perfil");
}
