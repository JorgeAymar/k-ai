/**
 * Next.js solo permite exportar funciones asíncronas desde un archivo con la directiva "use server".
 * Jest no lo detecta (no pasa por el compilador de Next) y el fallo rompe la pantalla en ejecución, así que se comprueba aquí.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "../../src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "node_modules" ? [] : files(p);
    return /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

/** Archivos cuya PRIMERA sentencia es la directiva "use server" (no cuenta una mención en un comentario). */
const useServer = files(SRC).filter((f) => {
  const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").trimStart();
  return /^(["'])use server\1/.test(code);
});

describe('archivos "use server"', () => {
  it("existen (si no, la prueba no comprueba nada)", () => {
    expect(useServer.length).toBeGreaterThan(5);
  });

  it.each(useServer.map((f) => [f.replace(SRC + "/", "")] as const))("%s solo exporta funciones asíncronas (y tipos)", (rel) => {
    const lines = readFileSync(join(SRC, rel), "utf8").split("\n");
    const bad = lines
      .map((l, i) => ({ l, n: i + 1 }))
      .filter(({ l }) => /^export\s+(const|let|var|class|enum|default|function\b(?!\*))/.test(l) && !/^export\s+(async\s+function|type|interface)\b/.test(l))
      .filter(({ l }) => !/^export\s+async\s+function/.test(l));
    expect(bad.map((b) => `${rel}:${b.n} ${b.l.trim().slice(0, 80)}`)).toEqual([]);
  });
});
