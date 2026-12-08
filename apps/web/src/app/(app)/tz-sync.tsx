"use client";
import { useEffect } from "react";
import { syncTimezone } from "./actions";

/** Si la zona horaria del teléfono no es la guardada en la cuenta, la actualiza (una vez por carga). */
export function TzSync({ current }: { current: string }) {
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== current) syncTimezone(tz).catch(() => {});
  }, [current]);
  return null;
}
