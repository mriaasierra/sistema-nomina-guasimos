import type { LucideIcon } from "lucide-react";

interface MiniStatProps {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  /**
   * Si se define, la tarjeta actúa como filtro/pestaña seleccionable
   * (p. ej. Activos/Retirados en /personal). Sin él conserva su rol
   * decorativo original.
   */
  onClick?: () => void;
  /** Estado visual seleccionado: borde y fondo dorados institucionales. */
  activa?: boolean;
}

export default function MiniStat({
  label,
  value,
  hint,
  icon: Icon,
  onClick,
  activa = false,
}: MiniStatProps) {
  const contenido = (
    <>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-royal-500/40 bg-royal-700/20 text-royal-700 dark:text-blue-300">
        <Icon className="h-[20px] w-[20px]" strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold uppercase tracking-wider text-muted">
          {label}
        </p>
        <p className="mt-1 truncate text-2xl font-bold tracking-tight text-ink">{value}</p>
        <p className="mt-0.5 truncate text-sm text-muted">{hint}</p>
      </div>
    </>
  );

  // Variante decorativa (sin filtro): idéntica a la original.
  if (!onClick) {
    return <div className="card card-hover flex items-center gap-4 p-4">{contenido}</div>;
  }

  // Variante seleccionable: mismo cuerpo, estados de foco y selección
  // austeros (borde dorado + fondo tenue), sin elementos extra.
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-gold/30 ${
        activa
          ? "border-gold/60 bg-gold/[0.06] shadow-gold"
          : "card card-hover cursor-pointer"
      }`}
    >
      {contenido}
    </button>
  );
}
