/**
 * Formato numérico único para toda la app. `tag` es la etiqueta BCP 47 del idioma (INTL[locale]);
 * por omisión es-MX: miles con coma y decimales con punto. Ej.: fmtInt(2190) → "2,190"; fmtDec(84) → "84.0".
 */
const DEFAULT_TAG = "es-MX";
const CACHE = new Map<string, Intl.NumberFormat>();
const nf = (tag: string, digits: number) => {
  const k = `${tag}|${digits}`;
  let f = CACHE.get(k);
  if (!f) CACHE.set(k, (f = new Intl.NumberFormat(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f;
};

export function fmtInt(n: number, tag = DEFAULT_TAG) {
  return nf(tag, 0).format(Math.round(n) || 0); // `|| 0` evita "-0"
}

export function fmtDec(n: number, digits = 1, tag = DEFAULT_TAG) {
  return nf(tag, digits).format(n);
}
