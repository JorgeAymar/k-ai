"use server";
import { cookies } from "next/headers";

/**
 * Recuerda que la persona cerró el aviso "Instala K-AI". La cookie la pone el servidor porque los
 * navegadores (Safari) borran a los pocos días lo que escribe JavaScript; así no vuelve a aparecer.
 */
export async function rememberInstallDismissed() {
  (await cookies()).set("kai_install_dismissed", "1", {
    path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax", secure: process.env.NODE_ENV === "production",
  });
}
