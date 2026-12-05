import { dict as es } from "./dict/es";
import { dict as en } from "./dict/en";
import { dict as pt } from "./dict/pt";
import type { Locale } from "./locales";

export type Dict = typeof es;
// Si falta una clave en en/pt, TypeScript falla aquí.
const DICTS: Record<Locale, Dict> = { es, en, pt };
export const getDictFor = (l: Locale): Dict => DICTS[l];
export * from "./locales";
