"use client";
import type { ResolvedItem } from "@kai/contracts";

/**
 * Borrador de comida entre la cámara y la revisión (solo en sessionStorage del dispositivo).
 * meal_id: la comida ya quedó registrada al analizarla; la revisión la reemplaza (PUT) en vez de crear otra.
 */
export type DraftItem = ResolvedItem & { unknown?: boolean; edited?: boolean };
export type Draft = { meal_id?: string; photo_key?: string; preview?: string; items: DraftItem[]; source: "photo" | "search" | "manual" | "text"; notes?: string; text?: string;
  /** Fecha y hora elegidas (zona del perfil); sin ellas, ahora. */
  when?: { date: string; time: string };
  /** Editando una comida ya guardada: sus datos actuales. */
  editing?: boolean; title?: string; type?: "breakfast" | "lunch" | "once" | "dinner" | "snack" };
const KEY = "kai_draft";
export const saveDraft = (d: Draft) => sessionStorage.setItem(KEY, JSON.stringify(d));
export const loadDraft = (): Draft | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { return null; } };
export const clearDraft = () => sessionStorage.removeItem(KEY);
