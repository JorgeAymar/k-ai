/** Logo K-AI: marca (cuadro lima con "K" y hoja) + nombre opcional. SVG en línea: sin peticiones extra. */
export function Logo({ size = 36, wordmark = true, className = "" }: { size?: number; wordmark?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
        <rect width="64" height="64" rx="16" fill="var(--color-primary)" />
        <path d="M21 17v30" stroke="var(--color-ink)" strokeWidth="7" strokeLinecap="round" />
        <path d="M40 18 25.5 32.5 41 47" fill="none" stroke="var(--color-ink)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M43 9c8.5-1 14 4.5 13.5 13-8.5 1-14-4.5-13.5-13Z" fill="var(--color-primary-soft)" />
        <path d="M45 11.5 54 20" stroke="var(--color-primary-strong)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {wordmark && <span className="font-display font-extrabold tracking-tight" style={{ fontSize: size * 0.62 }}>K-AI</span>}
    </span>
  );
}
