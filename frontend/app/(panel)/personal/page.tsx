"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserCheck,
  UserRoundMinus,
  UsersRound,
  X,
} from "lucide-react";
import EmployeeDetail from "@/components/EmployeeDetail";
import EmployeeWizard from "@/components/EmployeeWizard";
import MiniStat from "@/components/MiniStat";
import PageHeader from "@/components/PageHeader";
import StatusBadge from "@/components/StatusBadge";
import { ApiError } from "@/lib/api";
import {
  cargarCatalogos,
  type Catalogos,
} from "@/lib/api/catalogos";
import {
  actualizarEmpleado,
  crearEmpleado,
  listarEmpleados,
  retirarEmpleado,
} from "@/lib/api/empleados";
import {
  FECHA_CORTE,
  calcularEdad,
  formatoMoneda,
  hijosDelEmpleado,
  normalizarTexto,
  nombreCompleto,
  type Empleado,
} from "@/lib/empleados";

const entero = (valor: string): number | null => {
  if (valor.trim() === "") return null;
  const numero = Number(valor);
  return Number.isNaN(numero) ? null : numero;
};

/** Registros por página del directorio de empleados. */
const REGISTROS_POR_PAGINA = 10;

/** Opciones del selector de orden del directorio. */
const OPCIONES_ORDEN = [
  { value: "alfabetico", label: "Alfabético (A–Z)" },
  { value: "cedula", label: "Cédula (menor a mayor)" },
  { value: "cargo", label: "Cargo" },
] as const;

type OrdenDirectorio = (typeof OPCIONES_ORDEN)[number]["value"];

/** Cédula como número (sin puntos ni espacios); vacía → null (al final). */
function cedulaNumerica(cedula: string): number | null {
  const valor = (cedula ?? "").trim();
  if (!valor) return null;
  const digitos = Number(valor.replace(/[\D\s]/g, ""));
  return Number.isFinite(digitos) ? digitos : null;
}

/** Compacta espacios repetidos y extremos para comparar de forma estable. */
function compactar(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

/**
 * Números de página a mostrar en la barra de paginación. Con 7 páginas o
 * menos se listan todas; si no, se muestra una ventana alrededor de la
 * página actual con "…" en los saltos.
 */
function paginacionVentana(actual: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const celdas = new Set<number>([1, total, actual - 1, actual, actual + 1]);
  const paginas = [...celdas]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b);
  const resultado: (number | "…")[] = [];
  paginas.forEach((n, i) => {
    if (i > 0 && n - paginas[i - 1] > 1) resultado.push("…");
    resultado.push(n);
  });
  return resultado;
}

/** Estilo del tipo de nómina, tolerante a los nombres reales del catálogo. */
function claseTipoNomina(tipo: string): string {
  const valor = normalizarTexto(tipo);
  if (valor.includes("obrer")) {
    return "border-violet-500/25 bg-violet-500/10 text-violet-300";
  }
  if (valor.includes("empleado")) {
    return "border-gold/25 bg-gold/10 text-gold-light";
  }
  // Comisión de servicio y cualquier valor nuevo del catálogo: neutro.
  return "border-line bg-surface/60 text-muted";
}

const selectCls =
  "w-full appearance-none rounded-lg border border-line bg-surface/70 py-2.5 pl-3 pr-9 text-base text-ink outline-none transition focus:border-gold/50 focus:ring-2 focus:ring-gold/10";

const inputCls =
  "w-full rounded-lg border border-line bg-surface/70 px-3 py-2.5 text-base text-ink outline-none transition placeholder:text-subtle focus:border-gold/50 focus:ring-2 focus:ring-gold/10";

function mensajeDeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Ocurrió un error inesperado.";
}

/** Envoltorio para los select con flecha y etiqueta. */
function SelectControl({
  label,
  value,
  onChange,
  options,
  ariaLabel,
}: {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  options: readonly { value: string; label: string }[];
  ariaLabel: string;
}) {
  return (
    <div>
      <p className="section-label mb-2">{label}</p>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={selectCls}
          aria-label={ariaLabel}
        >
          {options.map((opcion) => (
            <option key={opcion.value} value={opcion.value}>
              {opcion.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
      </div>
    </div>
  );
}

export default function PersonalPage() {
  const [lista, setLista] = useState<Empleado[]>([]);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [totalServidor, setTotalServidor] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");

  // Filtros que viajan al backend (`oficina_id`, `tipo_nomina_id`).
  const [oficinaFiltro, setOficinaFiltro] = useState("Todos");
  const [tipoNominaFiltro, setTipoNominaFiltro] = useState("Todos");
  const [busqueda, setBusqueda] = useState("");

  // Página actual del directorio (10 registros por página).
  const [pagina, setPagina] = useState(1);

  /**
   * Vista del directorio por estado: "Activos" es la predeterminada (la
   * planilla y los conteos de trabajo); "Retirados" se consulta a demanda
   * desde la tarjeta del mismo nombre. El resto de filtros se combina.
   */
  const [vistaEstado, setVistaEstado] = useState<"Activos" | "Retirados">("Activos");

  /**
   * Orden del directorio (selector de la barra de filtros). "alfabetico"
   * es el predeterminado: apellidos + nombres A–Z con collation española
   * (`sensitivity: "base"` trata las tildes como neutras). El orden
   * persiste al cambiar de pestaña o filtros.
   */
  const [orden, setOrden] = useState<OrdenDirectorio>("alfabetico");

  // Filtros locales sin equivalente directo en el backend.
  const [avanzadosAbiertos, setAvanzadosAbiertos] = useState(false);
  const [edadMin, setEdadMin] = useState("");
  const [edadMax, setEdadMax] = useState("");
  const [tieneHijos, setTieneHijos] = useState<"Todos" | "Si" | "No">("Todos");
  const [fechaActual, setFechaActual] = useState<Date | null>(null);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [seleccionado, setSeleccionado] = useState<Empleado | null>(null);
  const [editando, setEditando] = useState<Empleado | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState("");
  const [aviso, setAviso] = useState<{
    mensaje: string;
    tono: "exito" | "baja";
  } | null>(null);

  // El primer render usa FECHA_CORTE en servidor y cliente; después se usa la fecha real.
  useEffect(() => setFechaActual(new Date()), []);
  const fechaRef = fechaActual ?? FECHA_CORTE;

  // Cambiar la búsqueda o cualquier filtro devuelve a la primera página.
  useEffect(() => {
    setPagina(1);
  }, [busqueda, vistaEstado, orden, oficinaFiltro, tipoNominaFiltro, edadMin, edadMax, tieneHijos]);

  /**
   * Carga el directorio desde `/api/empleados`.
   *
   * Los filtros de oficina y tipo de nómina viajan al servidor como
   * `oficina_id` / `tipo_nomina_id` (UUID de los catálogos reales). La
   * búsqueda libre, la edad y los hijos se aplican localmente
   * porque cubren campos que el parámetro `q` del backend no indexa.
   */
  const cargar = useCallback(
    async (cat: Catalogos) => {
      setCargando(true);
      setErrorCarga("");
      try {
        const { empleados, meta } = await listarEmpleados(
          {
            oficina_id: oficinaFiltro === "Todos" ? undefined : oficinaFiltro,
            tipo_nomina_id:
              tipoNominaFiltro === "Todos" ? undefined : tipoNominaFiltro,
            limit: 500,
            orderBy: "apellidos",
            orderDir: "asc",
          },
          cat,
        );
        setLista(empleados);
        setTotalServidor(Number(meta?.total ?? empleados.length));
      } catch (error) {
        setErrorCarga(mensajeDeError(error));
        setLista([]);
        setTotalServidor(0);
      } finally {
        setCargando(false);
      }
    },
    [oficinaFiltro, tipoNominaFiltro],
  );

  // Primera carga: obtiene catálogos y luego el directorio.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCargando(true);
      try {
        const cat = await cargarCatalogos();
        if (cancelado) return;
        setCatalogos(cat);
        await cargar(cat);
      } catch (error) {
        if (!cancelado) {
          setErrorCarga(mensajeDeError(error));
          setCargando(false);
        }
      }
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recarga cuando cambian los filtros que viajan al servidor.
  useEffect(() => {
    if (!catalogos) return;
    void cargar(catalogos);
  }, [catalogos, cargar]);

  const filtrados = useMemo(() => {
    const termino = normalizarTexto(busqueda.trim());
    const minEdad = entero(edadMin);
    const maxEdad = entero(edadMax);

    const resultado = lista.filter((emp) => {
      // Pestaña de estado: activos por defecto; retirados solo a demanda.
      if (vistaEstado === "Activos" && emp.estado !== "Activo") return false;
      if (vistaEstado === "Retirados" && emp.estado !== "Retirado") return false;

      // Búsqueda local: incluye los campos que el `q` del backend no indexa
      // (cargo, oficina, nombres de familiares).
      const coincideTexto =
        !termino ||
        [
          emp.cedula,
          emp.nombres,
          emp.apellidos,
          nombreCompleto(emp),
          emp.correo,
          emp.telefono,
          emp.cargo,
          emp.departamento,
          emp.tipoNomina,
          ...emp.cargaFamiliar.map((familiar) => familiar.nombre),
        ].some((campo) => normalizarTexto(campo).includes(termino));
      if (!coincideTexto) return false;

      const edad = calcularEdad(emp.fechaNacimiento, fechaRef);
      if (minEdad !== null && (edad === null || edad < minEdad)) return false;
      if (maxEdad !== null && (edad === null || edad > maxEdad)) return false;

      const hijos = hijosDelEmpleado(emp);
      if (tieneHijos === "Si" && hijos.length === 0) return false;
      if (tieneHijos === "No" && hijos.length > 0) return false;

      return true;
    });

    // ── Orden del directorio ────────────────────────────────────────────
    // Collation española: "sensitivity: base" hace neutras las tildes
    // (Muñoz junto a Mendoza, no desplazada al final) y "case" la caja.
    // `compactar` normaliza espacios repetidos y extremos.
    const colacion = new Intl.Collator("es", { sensitivity: "base" });
    const porApellido = (a: Empleado, b: Empleado) =>
      colacion.compare(compactar(a.apellidos), compactar(b.apellidos)) ||
      colacion.compare(compactar(a.nombres), compactar(b.nombres));

    if (orden === "cedula") {
      resultado.sort((a, b) => {
        const ca = cedulaNumerica(a.cedula);
        const cb = cedulaNumerica(b.cedula);
        if (ca !== null && cb !== null && ca !== cb) return ca - cb;
        // Cédulas vacías o empatadas: se ordenan alfabéticamente detrás.
        if (ca === null && cb !== null) return 1;
        if (ca !== null && cb === null) return -1;
        return porApellido(a, b);
      });
    } else if (orden === "cargo") {
      resultado.sort(
        (a, b) =>
          colacion.compare(compactar(a.cargo), compactar(b.cargo)) ||
          porApellido(a, b),
      );
    } else {
      // Predeterminado: alfabético por apellidos y nombres (A–Z).
      resultado.sort(porApellido);
    }

    return resultado;
  }, [
    lista,
    busqueda,
    vistaEstado,
    orden,
    edadMin,
    edadMax,
    tieneHijos,
    fechaRef,
  ]);

  // Paginación local sobre el listado filtrado: 10 registros por página.
  const totalPaginas = Math.max(
    1,
    Math.ceil(filtrados.length / REGISTROS_POR_PAGINA),
  );
  // Si los filtros redujeron el listado, la página se ajusta al rango real.
  const paginaActual = Math.min(pagina, totalPaginas);
  const inicioPagina = (paginaActual - 1) * REGISTROS_POR_PAGINA;
  const visibles = filtrados.slice(
    inicioPagina,
    inicioPagina + REGISTROS_POR_PAGINA,
  );
  const finPagina = Math.min(
    inicioPagina + REGISTROS_POR_PAGINA,
    filtrados.length,
  );

  /**
   * Al cambiar de página (p. ej. saltar a la 10), la vista se desplaza al
   * tope de la tabla con margen para el topbar fijo (`scroll-mt` en la
   * sección), de modo que la primera fila nunca quede recortada por la
   * cabecera sticky. No se ejecuta en la carga inicial ni si la página
   * derivada no cambió (ajustes por filtros).
   */
  const tablaRef = useRef<HTMLElement | null>(null);
  const ultimaPaginaVista = useRef(1);
  useEffect(() => {
    if (ultimaPaginaVista.current === paginaActual) return;
    ultimaPaginaVista.current = paginaActual;
    tablaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [paginaActual]);

  const activos = lista.filter((e) => e.estado === "Activo").length;
  const retirados = lista.filter((e) => e.estado === "Retirado").length;
  // Regla de vinculación vigente: Empleado / Obrero / Comisión de servicio.
  const obreros = lista.filter((e) =>
    normalizarTexto(e.tipoVinculacion ?? e.tipoNomina).includes("obrer"),
  ).length;
  const filtrosAvanzadosActivos = [
    edadMin,
    edadMax,
    tieneHijos !== "Todos",
  ].filter(Boolean).length;
  const hayFiltros =
    busqueda !== "" ||
    oficinaFiltro !== "Todos" ||
    tipoNominaFiltro !== "Todos" ||
    filtrosAvanzadosActivos > 0;

  const limpiarFiltros = () => {
    setBusqueda("");
    setOficinaFiltro("Todos");
    setTipoNominaFiltro("Todos");
    setEdadMin("");
    setEdadMax("");
    setTieneHijos("Todos");
  };

  /** Crea (`POST /empleados`) o actualiza (`PUT /empleados/:id`) vía API. */
  const guardarEmpleado = async (empleado: Empleado) => {
    if (!catalogos) return;
    const esEdicion = editando !== null;
    setGuardando(true);
    setErrorGuardado("");
    try {
      if (esEdicion) {
        await actualizarEmpleado(empleado.id, empleado);
      } else {
        await crearEmpleado(empleado);
      }
      await cargar(catalogos);
      setSeleccionado((prev) => (prev?.id === empleado.id ? empleado : prev));
      setEditando(null);
      setWizardOpen(false);
      setAviso({
        mensaje: esEdicion
          ? `${nombreCompleto(empleado)} fue actualizado correctamente.`
          : `${nombreCompleto(empleado)} fue registrado correctamente en el directorio.`,
        tono: "exito",
      });
    } catch (error) {
      setErrorGuardado(mensajeDeError(error));
    } finally {
      setGuardando(false);
    }
  };

  /** Baja lógica vía `PATCH /empleados/:id` con `estatus: "Retirado"`. */
  const desactivarEmpleado = async (empleado: Empleado) => {
    if (!catalogos) return;
    try {
      await retirarEmpleado(empleado.id);
      await cargar(catalogos);
      setSeleccionado((prev) =>
        prev?.id === empleado.id ? { ...prev, estado: "Retirado" as const } : prev,
      );
      setAviso({
        mensaje: `${nombreCompleto(empleado)} fue dado de baja y ya no figura como empleado activo.`,
        tono: "baja",
      });
    } catch (error) {
      setAviso({ mensaje: mensajeDeError(error), tono: "baja" });
    }
  };

  const abrirEdicion = (empleado: Empleado) => {
    setSeleccionado(null);
    setEditando(empleado);
  };

  const opcionesOficina = [
    { value: "Todos", label: "Todas las dependencias" },
    ...catalogos?.oficinas.map((oficina) => ({
      value: oficina.id,
      label: oficina.nombre,
    })) ?? [],
  ];
  const opcionesTipoNomina = [
    { value: "Todos", label: "Todos los tipos de vinculación" },
    ...catalogos?.tiposNomina.map((tipo) => ({
      value: tipo.id,
      label: tipo.nombre,
    })) ?? [],
  ];

  return (
    <>
      <PageHeader
        eyebrow="Gestión de talento humano"
        title="Personal"
        description="Directorio de empleados de la Alcaldía Bolivariana del Municipio Guásimos. Busque, filtre y consulte la ficha completa de cada funcionario."
        icon={UsersRound}
        action={
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-xs font-semibold text-navy-950 shadow-gold transition hover:bg-gold-light"
          >
            <Plus className="h-4 w-4" /> Nuevo Empleado
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MiniStat
          label="Total registros"
          value={cargando ? "…" : String(totalServidor)}
          hint="Directorio municipal"
          icon={UsersRound}
        />
        <MiniStat
          label="Empleados activos"
          value={String(activos)}
          hint="En ejercicio del cargo"
          icon={UserCheck}
          onClick={() => setVistaEstado("Activos")}
          activa={vistaEstado === "Activos"}
        />
        <MiniStat label="Obreros" value={String(obreros)} hint="Personal obrero" icon={UserRoundMinus} />
        <MiniStat
          label="Retirados"
          value={String(retirados)}
          hint="Egresos registrados"
          icon={X}
          onClick={() => setVistaEstado("Retirados")}
          activa={vistaEstado === "Retirados"}
        />
      </div>

      {aviso && (
        <div
          className={`mt-5 flex items-center gap-3 rounded-xl border px-4 py-3 ${
            aviso.tono === "baja"
              ? "border-rose-500/40 bg-rose-500/[0.08]"
              : "border-gold/40 bg-gold/[0.08]"
          }`}
        >
          {aviso.tono === "baja" ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-gold-light" />
          )}
          <p
            className={`flex-1 text-sm ${
              aviso.tono === "baja"
                ? "text-rose-700 dark:text-rose-200"
                : "text-gold-light"
            }`}
          >
            {aviso.mensaje}
          </p>
          <button
            type="button"
            onClick={() => setAviso(null)}
            aria-label="Cerrar aviso"
            className="rounded-md p-1 text-muted transition hover:bg-card hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Buscador y filtros */}
      <section className="card mt-5 p-4 sm:p-5">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center">
          <div className="relative w-full min-w-[260px] xl:flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por cédula, nombre, cargo o hijo…"
              className="w-full rounded-lg border border-line bg-surface/70 py-2.5 pl-10 pr-10 text-base text-ink outline-none transition placeholder:text-subtle focus:border-gold/50 focus:ring-2 focus:ring-gold/10"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-muted transition hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Primera fila de controles: dependencia (ancho acotado) y tipo
              de vinculación (compacto); el buscador toma el resto. */}
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 xl:w-auto xl:flex-none">
            <div className="relative w-full shrink-0 sm:w-56 md:w-60 xl:w-60">
              <select
                value={oficinaFiltro}
                onChange={(e) => setOficinaFiltro(e.target.value)}
                className={selectCls}
                aria-label="Filtrar por dependencia"
              >
                {opcionesOficina.map((opcion) => (
                  <option key={opcion.value} value={opcion.value}>
                    {opcion.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            </div>

            <div className="relative min-w-[150px] w-full shrink-0 sm:w-auto sm:flex-none">
              <select
                value={tipoNominaFiltro}
                onChange={(e) => setTipoNominaFiltro(e.target.value)}
                className={selectCls}
                aria-label="Filtrar por tipo de vinculación"
              >
                {opcionesTipoNomina.map((opcion) => (
                  <option key={opcion.value} value={opcion.value}>
                    {opcion.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            </div>
          </div>
          </div>

          {/* Segunda fila FIJA: siempre debajo de la primera, el selector
              de orden y los filtros avanzados, alineados a la izquierda. */}
          <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-3">
            {/* Orden del directorio: alfabético, cédula o cargo */}
            <div className="relative min-w-[150px] flex-1 xl:min-w-0 xl:flex-none">
              <select
                value={orden}
                onChange={(e) => setOrden(e.target.value as OrdenDirectorio)}
                className={selectCls}
                aria-label="Orden del directorio"
              >
                {OPCIONES_ORDEN.map((opcion) => (
                  <option key={opcion.value} value={opcion.value}>
                    {opcion.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            </div>

            <button
              type="button"
              onClick={() => setAvanzadosAbiertos((abierto) => !abierto)}
              aria-expanded={avanzadosAbiertos}
              className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line px-3 py-2.5 text-sm font-medium text-muted transition hover:border-gold/40 hover:text-gold"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filtros avanzados
              {filtrosAvanzadosActivos > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gold/15 px-1.5 text-xs font-semibold text-gold-light">
                  {filtrosAvanzadosActivos}
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 transition ${avanzadosAbiertos ? "rotate-180" : ""}`}
              />
            </button>

            {hayFiltros && (
              <button
                type="button"
                onClick={limpiarFiltros}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2.5 text-sm font-medium text-muted transition hover:border-gold/40 hover:text-gold xl:col-span-1"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Limpiar
              </button>
            )}
          </div>
        </div>

        {avanzadosAbiertos && (
          <div className="mt-4 border-t border-line/80 pt-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div>
                <p className="section-label mb-2">Edad del empleado</p>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={16}
                    max={100}
                    value={edadMin}
                    onChange={(e) => setEdadMin(e.target.value)}
                    placeholder="Mín."
                    aria-label="Edad mínima del empleado"
                    className={inputCls}
                  />
                  <span className="text-sm text-subtle">—</span>
                  <input
                    type="number"
                    min={16}
                    max={100}
                    value={edadMax}
                    onChange={(e) => setEdadMax(e.target.value)}
                    placeholder="Máx."
                    aria-label="Edad máxima del empleado"
                    className={inputCls}
                  />
                </div>
              </div>

              <SelectControl
                label="¿Tiene hijos?"
                value={tieneHijos}
                onChange={(valor) => setTieneHijos(valor as "Todos" | "Si" | "No")}
                options={[
                  { value: "Todos", label: "Todos" },
                  { value: "Si", label: "Sí" },
                  { value: "No", label: "No" },
                ]}
                ariaLabel="Filtrar por tenencia de hijos"
              />
            </div>
            <p className="mt-3 text-xs text-subtle">
              Los filtros se combinan entre sí.
            </p>
          </div>
        )}
      </section>

      {/* Tabla */}
      {/* Sin overflow-hidden: el thead sticky de la tabla necesita que la
          tarjeta no sea un contenedor de recorte (rompería el pegado).
          min-w-0: la tarjeta nunca se expande más allá del viewport.
          scroll-mt-24 (96px): margen de scroll para el topbar fijo (72px)
          cuando la vista salta al tope de la tabla al cambiar de página. */}
      <section ref={tablaRef} className="card mt-5 min-w-0 scroll-mt-24">
        <div className="flex items-center justify-between gap-3 border-b border-line/80 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Directorio de empleados</h2>
            <p className="mt-0.5 text-sm text-muted">
              {cargando
                ? "Cargando directorio desde el servidor…"
                : `${filtrados.length} de ${totalServidor} registros`}
            </p>
          </div>
        </div>

        {errorCarga && (
          <div className="flex items-center gap-3 border-b border-rose-500/30 bg-rose-500/[0.06] px-5 py-3">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" />
            <p className="flex-1 text-sm text-rose-700 dark:text-rose-200">{errorCarga}</p>
          </div>
        )}

        {cargando ? (
          <div className="flex items-center justify-center gap-3 px-5 py-16 text-muted">
            <Loader2 className="h-5 w-5 animate-spin text-gold" />
            <span className="text-sm">Consultando el directorio oficial…</span>
          </div>
        ) : filtrados.length > 0 ? (
          <>
          {/* min-w-0 + table-fixed: la tabla nunca crece más allá de su
              contenedor (el layout automático la ensanchaba con el
              contenido de cada página y sangraba por la derecha en xl,
              donde el wrapper no recorta para permitir el thead sticky). */}
          <div className="min-w-0 overflow-x-auto w-full max-w-full xl:overflow-visible">
            <table className="directorio-tabla table-fixed w-full min-w-[480px] border-collapse">
              <thead>
                <tr className="border-b border-line/80 bg-surface/40">
                  <th className="table-head w-[11%]">Cédula</th>
                  <th className="table-head w-[19%]">Empleado</th>
                  <th className="table-head w-[12%]">Cargo</th>
                  <th className="table-head w-[12%]">Dependencia</th>
                  <th className="table-head w-[12%]">Vinculación</th>
                  <th className="table-head w-[12%]">Sueldo base</th>
                  <th className="table-head w-[10%]">Estatus</th>
                  <th className="table-head w-[12%]">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {visibles.map((emp) => {
                  const iniciales = `${emp.nombres[0] ?? ""}${emp.apellidos[0] ?? ""}`.toUpperCase();
                  return (
                    <tr key={emp.id} className="group transition hover:bg-card/25">
                      <td className="table-cell font-mono text-muted">{emp.cedula || "—"}</td>
                      <td className="table-cell">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/70 bg-card/60 text-[11px] font-semibold text-gold-light transition group-hover:border-gold/40">
                            {iniciales}
                          </span>
                          <span className="min-w-0 whitespace-normal break-words leading-snug">
                            <span className="block font-medium text-ink">
                              {nombreCompleto(emp)}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted">
                              {emp.correo || "—"}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="table-cell whitespace-normal break-words leading-snug text-muted">
                        <span className="block max-w-[170px]">{emp.cargo}</span>
                      </td>
                      <td className="table-cell whitespace-normal break-words leading-snug text-muted">
                        <span className="block max-w-[170px]">{emp.departamento}</span>
                      </td>
                      <td className="table-cell">
                        <span
                          className={`inline-block max-w-full whitespace-normal break-words rounded-full border px-2.5 py-1 text-left text-xs font-semibold leading-tight ${claseTipoNomina(emp.tipoNomina)}`}
                        >
                          {emp.tipoNomina}
                        </span>
                      </td>
                      <td className="table-cell font-medium text-ink">
                        {formatoMoneda(emp.sueldoBase)}
                      </td>
                      <td className="table-cell">
                        <StatusBadge status={emp.estado} />
                      </td>
                      <td className="table-cell">
                        <button
                          type="button"
                          onClick={() => setSeleccionado(emp)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-line/70 px-2 py-1 text-xs font-medium text-muted transition hover:border-gold/40 hover:bg-gold/10 hover:text-gold"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          <span className="leading-tight">Ver ficha</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Paginación: 10 registros por página */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/80 px-5 py-3">
            <p className="text-xs text-muted">
              Mostrando {inicioPagina + 1}–{finPagina} de {filtrados.length}{" "}
              registro{filtrados.length === 1 ? "" : "s"}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPagina(paginaActual - 1)}
                disabled={paginaActual <= 1}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-muted transition hover:border-gold/40 hover:text-gold disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Anterior
              </button>
              {paginacionVentana(paginaActual, totalPaginas).map((n, i) =>
                n === "…" ? (
                  <span key={`sep-${i}`} className="px-1 text-xs text-subtle">
                    …
                  </span>
                ) : (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPagina(n)}
                    aria-current={n === paginaActual ? "page" : undefined}
                    className={`min-w-[30px] rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                      n === paginaActual
                        ? "border-gold/50 bg-gold/10 text-gold"
                        : "border-line text-muted hover:border-gold/40 hover:text-gold"
                    }`}
                  >
                    {n}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() => setPagina(paginaActual + 1)}
                disabled={paginaActual >= totalPaginas}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-muted transition hover:border-gold/40 hover:text-gold disabled:pointer-events-none disabled:opacity-40"
              >
                Siguiente <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          </>
        ) : (
          <div className="px-5 py-16 text-center">
            <Search className="mx-auto h-8 w-8 text-subtle" />
            <p className="mt-3 text-base font-medium text-muted">
              No se encontraron empleados
            </p>
            <p className="mt-1 text-sm text-muted">
              Intente con otro término de búsqueda o ajuste los filtros seleccionados.
            </p>
            <button
              type="button"
              onClick={limpiarFiltros}
              className="mt-4 rounded-lg border border-gold/30 bg-gold/[0.06] px-4 py-2 text-sm font-medium text-gold transition hover:bg-gold/10"
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </section>

      <EmployeeWizard
        open={wizardOpen || editando !== null}
        empleado={editando}
        catalogos={
          catalogos ?? {
            oficinas: [],
            cargos: [],
            tiposNomina: [],
            nombreOficina: () => "—",
            nombreCargo: () => "—",
            nombreTipoNomina: () => "—",
          }
        }
        guardando={guardando}
        error={errorGuardado}
        onClose={() => {
          setWizardOpen(false);
          setEditando(null);
          setErrorGuardado("");
        }}
        onSave={guardarEmpleado}
      />
      <EmployeeDetail
        empleado={seleccionado}
        onClose={() => setSeleccionado(null)}
        onEditar={abrirEdicion}
        onDesactivar={desactivarEmpleado}
      />
    </>
  );
}
