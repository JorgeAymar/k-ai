"use client";
import { useEffect, useState } from "react";

/** Envía la zona horaria del navegador para que el "día" de comidas sea el local. */
export function TzInput() {
  const [tz, setTz] = useState("");
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  return <input type="hidden" name="tz" value={tz} />;
}
