import { Fragment, type ReactNode } from "react";

/** Inline: solo **negrita**; todo lo demás es texto (React escapa; no hay HTML, imágenes ni enlaces). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part.replace(/\*\*/g, "")}</Fragment>);
}

type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };

/** Bloques permitidos: párrafos, listas con viñeta y listas numeradas. Los encabezados "#" pasan a párrafo. */
export function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of src.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) { blocks.push({ kind: "p", lines: [] }); continue; }
    const ul = /^[-*•]\s+(.*)$/.exec(line), ol = /^\d+[.)]\s+(.*)$/.exec(line);
    const kind = ul ? "ul" : ol ? "ol" : "p";
    const last = blocks[blocks.length - 1];
    if (kind === "p") {
      const text = line.replace(/^#{1,6}\s+/, "");
      if (last?.kind === "p") last.lines.push(text); else blocks.push({ kind: "p", lines: [text] });
    } else {
      const item = (ul ?? ol)![1]!;
      if (last?.kind === kind) last.items.push(item); else blocks.push({ kind, items: [item] });
    }
  }
  return blocks.filter((b) => (b.kind === "p" ? b.lines.length > 0 : true));
}

export function SafeMarkdown({ text }: { text: string }) {
  return (
    <div className="space-y-2 break-words">
      {parseBlocks(text).map((b, i) =>
        b.kind === "p" ? <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l)}</Fragment>)}</p>
        : b.kind === "ul" ? <ul key={i} className="list-disc space-y-1 pl-5 marker:text-primary-line">{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>
        : <ol key={i} className="list-decimal space-y-1 pl-5">{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ol>)}
    </div>
  );
}
