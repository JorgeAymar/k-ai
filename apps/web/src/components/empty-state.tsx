/** Estado vacío común: icono, qué falta y (opcional) la acción para llenarlo. */
export function EmptyState({ icon, title, children, className = "card p-8" }: { icon: React.ReactNode; title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center gap-2 text-center ${className}`}>
      <span className="text-primary-strong">{icon}</span>
      <p className="text-sm font-semibold">{title}</p>
      {children}
    </div>
  );
}
