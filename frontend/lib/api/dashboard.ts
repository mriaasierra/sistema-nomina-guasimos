/**
 * Adaptador del dashboard: agrega en una sola llamada los datos reales del
 * backend (empleados, periodos de nómina, vacaciones, bonos y liquidaciones)
 * y los traduce a los modelos que usa la vista de inicio.
 */

import type { Empleado } from "@/lib/empleados";
import { formatoMoneda, nombreCompleto } from "@/lib/empleados";
import type { Movement, Status } from "@/lib/data";
import { cargarCatalogos, type Catalogos } from "./catalogos";
import { listarEmpleados } from "./empleados";
import { api } from "@/lib/api";
import { aQuery, fechaLegible, numeroBackend } from "./comunes";
import type { PeriodoRow } from "./nomina";
import type { BonoVacacionalRow, VacacionRow } from "./vacaciones";
import type { LiquidacionRow } from "./liquidaciones";

export interface DistribucionPersonal {
  dependencia: string;
  cantidad: number;
  porcentaje: number;
  color: string;
}

export interface ResumenEjecutivo {
  empleadosActivos: number;
  empleadosDelta: string;
  nominaPeriodo: string;
  nominaMonto: string;
  vacacionesEnCurso: number;
  vacacionesDetalle: string;
  liquidacionesPendientes: number;
  liquidacionesDetalle: string;
}

export interface DatosDashboard {
  resumen: ResumenEjecutivo;
  movimientos: Movement[];
  distribucion: DistribucionPersonal[];
  catalogos: Catalogos;
  empleados: Empleado[];
  /**
   * Próximos vencimientos reales (nada de fechas quemadas): cierres
   * quincenales de nómina (día 15 y último día de mes) e inicios de
   * vacaciones pendientes, ordenados cronológicamente desde hoy.
   */
  vencimientos: Vencimiento[];
}

/** Item de la tarjeta "Próximos vencimientos" del dashboard. */
export interface Vencimiento {
  dia: string;
  mes: string;
  titulo: string;
  detalle: string;
}

/** Abreviaturas de mes para la insignia de la tarjeta (p. ej. "DIC"). */
const MESES_CORTOS = [
  "ENE", "FEB", "MAR", "ABR", "MAY", "JUN",
  "JUL", "AGO", "SEP", "OCT", "NOV", "DIC",
];

const COLORES = [
  "bg-gold",
  "bg-sky-400",
  "bg-emerald-400",
  "bg-violet-400",
  "bg-rose-400",
  "bg-amber-400",
];

/** Ordena movimientos por fecha (dd/mm/aaaa) de más reciente a más antiguo. */
function porFechaDescendente(a: Movement, b: Movement): number {
  const aISO = a.date.split("/").reverse().join("");
  const bISO = b.date.split("/").reverse().join("");
  return bISO.localeCompare(aISO);
}

function fechaDeRegistro(valor?: string | null): string {
  return fechaLegible(valor) || "—";
}

/**
 * Cierres quincenales de nómina desde hoy: la planilla corta el día 15
 * (1ª quincena) y el último día del mes (2ª quincena). Son los únicos
 * vencimientos que existen siempre, sin importar el rol de la sesión.
 */
function cierresNominaDesde(hoy: Date): Array<{ fecha: Date; quincena: 1 | 2 }> {
  const diasDelMes = (anio: number, mes: number) =>
    new Date(anio, mes + 1, 0).getDate();
  const hoySinHora = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());

  const candidatos: Array<{ fecha: Date; quincena: 1 | 2 }> = [];
  for (let paso = 0; paso < 3; paso++) {
    const anio = hoy.getFullYear();
    const mes = hoy.getMonth() + paso;
    candidatos.push({
      fecha: new Date(anio, mes, 15),
      quincena: 1,
    });
    candidatos.push({
      fecha: new Date(anio, mes, diasDelMes(anio, mes)),
      quincena: 2,
    });
  }
  // `new Date(anio, mes, ...)` normaliza solo los desbordes de mes.
  return candidatos.filter((cierre) => cierre.fecha >= hoySinHora);
}

/**
 * Parsea solo la parte de fecha de un valor del backend
 * ("2026-12-20T04:00:00.000Z" → 20/12/2026 como Date local), sin que la
 * zona horaria desplace el día.
 */
function soloFecha(valor?: string | null): Date | null {
  if (!valor) return null;
  const partes = String(valor).slice(0, 10).split("-").map(Number);
  if (partes.length !== 3 || partes.some((n) => Number.isNaN(n))) return null;
  const [anio, mes, dia] = partes;
  return new Date(anio, mes - 1, dia);
}

/** Carga todos los datos reales del panel de control.
 *
 * `rol` filtra las fuentes: el rol "nomina" no tiene acceso a vacaciones,
 * bonos vacacionales ni liquidaciones (403 en esas APIs), así que no se
 * le piden y su resumen muestra 0 en esos conceptos.
 */
export async function cargarDashboard(rol?: string): Promise<DatosDashboard> {
  const catalogos = await cargarCatalogos();
  const esNomina = rol === "nomina";

  const [empleados, periodos, vacaciones, bonos, liquidaciones] =
    await Promise.all([
      listarEmpleados({ limit: 500 }, catalogos),
      api.get<PeriodoRow[]>(`/nominas-periodos${aQuery({ limit: 5 })}`),
      esNomina
        ? Promise.resolve({ data: [] as VacacionRow[] })
        : api.get<VacacionRow[]>(`/vacaciones${aQuery({ limit: 500 })}`),
      esNomina
        ? Promise.resolve({ data: [] as BonoVacacionalRow[] })
        : api.get<BonoVacacionalRow[]>(`/bonos-vacacionales${aQuery({ limit: 5 })}`),
      esNomina
        ? Promise.resolve({ data: [] as LiquidacionRow[] })
        : api.get<LiquidacionRow[]>(`/liquidaciones${aQuery({ limit: 500 })}`),
    ]);

  const listaEmpleados = empleados.empleados;
  const porId = new Map(listaEmpleados.map((emp) => [emp.id, emp]));

  const activos = listaEmpleados.filter((emp) => emp.estado === "Activo");

  // Empleados registrados este mes, para el delta de la tarjeta principal.
  const hoy = new Date();
  const prefijoMes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
  const nuevosEsteMes = listaEmpleados.filter((empleado) =>
    empleado.creadoEn?.startsWith(prefijoMes),
  ).length;

  // Última nómina procesada (la más reciente por fecha de corte).
  const listaPeriodos = Array.isArray(periodos.data) ? periodos.data : [];
  const ultimaNomina = listaPeriodos[0];

  const listaVacaciones = Array.isArray(vacaciones.data) ? vacaciones.data : [];
  const enDisfrute = listaVacaciones.filter(
    (fila) =>
      String(fila.estatus ?? "").toLowerCase().includes("disfrut") &&
      !String(fila.estatus ?? "").toLowerCase().includes("disfrutado"),
  ).length;

  const listaLiquidaciones = Array.isArray(liquidaciones.data)
    ? liquidaciones.data
    : [];
  const pendientes = listaLiquidaciones.filter((fila) => {
    const estatus = String(fila.estatus ?? "").toLowerCase();
    return estatus.includes("pend") || estatus.includes("revis");
  });
  const enRevision = listaLiquidaciones.filter((fila) =>
    String(fila.estatus ?? "").toLowerCase().includes("revis"),
  ).length;

  // Movimientos recientes combinando las fuentes reales.
  const movimientos: Movement[] = [];

  for (const fila of listaPeriodos) {
    const mes = Number(fila.mes) || hoy.getMonth() + 1;
    const nombreMes = [
      "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
      "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
    ][mes - 1] ?? "";
    movimientos.push({
      id: fila.id.slice(0, 8).toUpperCase(),
      type: "Nómina",
      detail: `Nómina ${String(fila.tipo ?? "quincenal").toLowerCase()} · ${nombreMes}`,
      reference: `${Number(fila.cantidad_empleados ?? 0)} empleados`,
      date: fechaDeRegistro(fila.fecha_corte ?? fila.created_at),
      amount: formatoMoneda(numeroBackend(fila.total_neto)),
      status: "Procesada" as Status,
    });
  }

  for (const fila of Array.isArray(bonos.data) ? bonos.data : []) {
    const empleado = porId.get(fila.empleado_id);
    movimientos.push({
      id: fila.id.slice(0, 8).toUpperCase(),
      type: "Bono Vacacional",
      detail: "Bono vacacional (15 días × sueldo diario)",
      reference: empleado ? `${nombreCompleto(empleado)} · Céd. ${empleado.cedula}` : "Empleado no registrado",
      date: fechaDeRegistro(fila.fecha_pago ?? fila.created_at),
      amount: formatoMoneda(numeroBackend(fila.monto_bono)),
      status: (fila.pagado ? "Pagado" : "Pendiente") as Status,
    });
  }

  for (const fila of listaVacaciones.slice(0, 4)) {
    const empleado = porId.get(fila.empleado_id);
    movimientos.push({
      id: fila.id.slice(0, 8).toUpperCase(),
      type: "Vacaciones",
      detail: "Periodo de vacaciones registrado",
      reference: empleado ? `${nombreCompleto(empleado)} · Céd. ${empleado.cedula}` : "Empleado no registrado",
      date: fechaDeRegistro(fila.fecha_inicio ?? fila.created_at),
      amount: null,
      status: "Registrado" as Status,
    });
  }

  for (const fila of listaLiquidaciones.slice(0, 3)) {
    const empleado = porId.get(fila.empleado_id);
    movimientos.push({
      id: fila.id.slice(0, 8).toUpperCase(),
      type: "Liquidación",
      detail: `Finiquito por ${String(fila.motivo ?? "retiro").toLowerCase()}`,
      reference: empleado ? `${nombreCompleto(empleado)} · Céd. ${empleado.cedula}` : "Empleado no registrado",
      date: fechaDeRegistro(fila.fecha_retiro ?? fila.created_at),
      amount: formatoMoneda(numeroBackend(fila.monto_neto_liquidacion)),
      status: "Pagado" as Status,
    });
  }

  for (const empleado of activos.slice(0, 2)) {
    movimientos.push({
      id: empleado.id.slice(0, 8).toUpperCase(),
      type: "Personal",
      detail: "Ingreso registrado en el directorio",
      reference: `${nombreCompleto(empleado)} · Céd. ${empleado.cedula}`,
      date: empleado.fechaIngreso || "—",
      amount: null,
      status: "Registrado" as Status,
    });
  }

  movimientos.sort(porFechaDescendente);

  // ── Próximos vencimientos (reales, sin fechas quemadas) ──────────────
  const hoySinHora = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const itemsVencimiento: Array<{ orden: Date; vencimiento: Vencimiento }> = [];

  for (const cierre of cierresNominaDesde(hoy)) {
    itemsVencimiento.push({
      orden: cierre.fecha,
      vencimiento: {
        dia: String(cierre.fecha.getDate()),
        mes: MESES_CORTOS[cierre.fecha.getMonth()],
        titulo: "Cierre de nómina",
        detalle: `${cierre.quincena}ª quincena de ${mesNombre(
          cierre.fecha.getMonth() + 1,
        ).toLowerCase()}`,
      },
    });
  }

  // Inicios de vacaciones con estatus pendiente a partir de hoy. Para el
  // rol "nomina" la lista llega vacía (sin acceso a /vacaciones), así que
  // solo ve los cierres de nómina.
  for (const fila of listaVacaciones) {
    const estatus = String(fila.estatus ?? "").toLowerCase();
    if (!estatus.includes("pend")) continue;
    const inicio = soloFecha(fila.fecha_inicio);
    if (!inicio || inicio < hoySinHora) continue;
    const empleado = porId.get(fila.empleado_id);
    itemsVencimiento.push({
      orden: inicio,
      vencimiento: {
        dia: String(inicio.getDate()),
        mes: MESES_CORTOS[inicio.getMonth()],
        titulo: empleado
          ? `Vacaciones de ${empleado.nombres.split(" ")[0]} ${
              empleado.apellidos.split(" ")[0]
            }`
          : "Inicio de vacaciones",
        detalle: `Pendiente por disfrutar · ${Number(fila.dias_habiles ?? 0) || 0} días hábiles`,
      },
    });
  }

  itemsVencimiento.sort((a, b) => a.orden.getTime() - b.orden.getTime());
  const vencimientos = itemsVencimiento
    .slice(0, 4)
    .map((item) => item.vencimiento);

  // Distribución del personal activo por oficina (catálogo real).
  const conteo = new Map<string, number>();
  for (const empleado of activos) {
    const nombre = empleado.departamento || "Sin oficina";
    conteo.set(nombre, (conteo.get(nombre) ?? 0) + 1);
  }
  const totalActivos = activos.length || 1;
  const distribucion: DistribucionPersonal[] = [...conteo.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([dependencia, cantidad], indice) => ({
      dependencia,
      cantidad,
      porcentaje: Math.round((cantidad / totalActivos) * 100),
      color: COLORES[indice % COLORES.length],
    }));

  return {
    resumen: {
      empleadosActivos: activos.length,
      empleadosDelta: `+${nuevosEsteMes} este mes`,
      nominaPeriodo: ultimaNomina
        ? `${mesNombre(Number(ultimaNomina.mes))} ${Number(ultimaNomina.anio) || ""} · ${Number(ultimaNomina.quincena) || 1}ª quincena`.trim()
        : "Sin registros",
      nominaMonto: ultimaNomina
        ? formatoMoneda(numeroBackend(ultimaNomina.total_neto))
        : "—",
      vacacionesEnCurso: enDisfrute,
      vacacionesDetalle: `${listaVacaciones.length} registros en total`,
      liquidacionesPendientes: pendientes.length,
      liquidacionesDetalle: `${enRevision} en revisión`,
    },
    movimientos: movimientos.slice(0, 8),
    distribucion,
    catalogos,
    empleados: listaEmpleados,
    vencimientos,
  };
}

function mesNombre(numero: number): string {
  return (
    [
      "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
      "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
    ][numero - 1] ?? ""
  );
}
