"use client";
import type { ResolvedItem } from "@kai/contracts";

/** Borrador de comida entre la cámara y la revisión (solo en sessionStorage del dispositivo). */
export type DraftItem = ResolvedItem & { unknown?: boolean; edited?: boolean };
export type Draft = { photo_key?: string; preview?: string; items: DraftItem[]; source: "photo" | "search" | "manual" | "text"; notes?: string; text?: string };
const KEY = "kai_draft";
export const saveDraft = (d: Draft) => sessionStorage.setItem(KEY, JSON.stringify(d));
export const loadDraft = (): Draft | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { return null; } };
export const clearDraft = () => sessionStorage.removeItem(KEY);
