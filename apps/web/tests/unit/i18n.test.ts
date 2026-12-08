import { getDictFor, fmt, fromAcceptLanguage, isLocale, LOCALES, DEFAULT_LOCALE, INTL, LOCALE_LABEL } from "@/i18n";

type Tree = { [k: string]: unknown };
function leaves(o: unknown, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof o === "string") { out.set(prefix, o); return out; }
  if (Array.isArray(o)) { o.forEach((v, i) => leaves(v, `${prefix}[${i}]`).forEach((x, k) => out.set(k, x))); return out; }
  if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o as Tree)) leaves(v, prefix ? `${prefix}.${k}` : k).forEach((x, kk) => out.set(kk, x));
    return out;
  }
  out.set(prefix, `<${typeof o}>`);
  return out;
}
const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("dictionaries", () => {
  const es = leaves(getDictFor("es"));

  it("es has a meaningful number of keys", () => expect(es.size).toBeGreaterThan(100));

  it.each(["en", "pt"] as const)("%s has exactly the same key structure as es", (l) => {
    const other = leaves(getDictFor(l));
    const missing = [...es.keys()].filter((k) => !other.has(k));
    const extra = [...other.keys()].filter((k) => !es.has(k));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });

  it.each(["es", "en", "pt"] as const)("%s: every leaf is a non-empty string", (l) => {
    // leaves() marks non-string leaves as "<type>"; strings must be non-blank.
    // Excepción: las recetas de respaldo (email.recipes.*) llevan minutos y kcal numéricos.
    const isRecipeNumber = (k: string, v: string) => /^email\.(recipes|dinners)\.\w+\.(minutes|kcal)$/.test(k) && v === "<number>";
    const bad = [...leaves(getDictFor(l))].filter(([k, v]) => !isRecipeNumber(k, v) && (!v.trim() || /^<(number|boolean|undefined|function|object|bigint|symbol)>$/.test(v))).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it.each(["en", "pt"] as const)("%s uses the same {placeholders} as es in every string", (l) => {
    const other = leaves(getDictFor(l));
    const diff = [...es].filter(([k, v]) => other.has(k) && vars(v).join() !== vars(other.get(k)!).join())
      .map(([k, v]) => `${k}: es{${vars(v)}} ${l}{${vars(other.get(k)!)}}`);
    expect(diff).toEqual([]);
  });

  it("getDictFor returns distinct dictionaries per locale", () => {
    expect(getDictFor("en")).not.toBe(getDictFor("es"));
    expect(getDictFor("en").email.rules.walk).not.toBe(getDictFor("es").email.rules.walk);
  });
});

describe("fmt", () => {
  it("replaces known vars, including numbers and repeats", () => {
    expect(fmt("{a} + {a} = {b}", { a: 1, b: "2" })).toBe("1 + 1 = 2");
  });
  it("leaves unknown vars untouched", () => expect(fmt("Hi {name} {x}", { name: "Ana" })).toBe("Hi Ana {x}"));
  it("no vars / empty", () => {
    expect(fmt("plain")).toBe("plain");
    expect(fmt("")).toBe("");
    expect(fmt("{x}")).toBe("{x}");
  });
  it("values with $ patterns are inserted literally", () => expect(fmt("{v}", { v: "$& $1 $$" })).toBe("$& $1 $$"));
  it("zero is a valid value", () => expect(fmt("{n} kcal", { n: 0 })).toBe("0 kcal"));
  it("does not treat prototype keys as vars", () => expect(fmt("{toString}", {})).toBe("{toString}"));
});

describe("locales", () => {
  it("constants are consistent", () => {
    expect(LOCALES).toEqual(["es", "en", "pt"]);
    expect(DEFAULT_LOCALE).toBe("es");
    for (const l of LOCALES) { expect(INTL[l]).toMatch(/^[a-z]{2}-[A-Z]{2}$/); expect(LOCALE_LABEL[l]).toBeTruthy(); }
  });
  it("isLocale", () => {
    expect(LOCALES.every(isLocale)).toBe(true);
    for (const v of ["EN", "fr", "", null, undefined, 1, {}, "es-MX"]) expect(isLocale(v)).toBe(false);
  });
  it.each([
    ["pt-BR,pt;q=0.9,en;q=0.8", "pt"],
    ["en-US,en;q=0.9", "en"],
    ["EN-gb", "en"],
    ["fr-FR,fr;q=0.9,en;q=0.5", "en"],
    ["de, fr", "es"],
    ["", "es"],
    [null, "es"],
    [undefined, "es"],
    ["*", "es"],
    ["  es-AR ; q=1", "es"],
  ])("fromAcceptLanguage(%p) -> %s", (h, want) => expect(fromAcceptLanguage(h as string | null)).toBe(want));
});
