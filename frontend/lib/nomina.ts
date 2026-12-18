/**
 * Cálculos y datos del módulo de Nómina y Pagos.
 * Alcaldía Bolivariana del Municipio Guásimos
 *
 * Estructura institucional de la planilla (columnas oficiales):
 * Cédula · Primer Nombre · Primer Apellido · Fecha de Ingreso · Cargo ·
 * Sueldo Base · Quincena · Prima de Profesionalización · Prima de Antigüedad ·
 * Prima por Hijo · Monto a Otorgar · Pago Mensual · S.S.O. · P.I.E. ·
 * F.A.O.V. · TSS · Total Ded. · Monto a Pagar.
 */

import {
  cargosOficiales,
  cargoOficial,
  PORCENTAJES_PROFESIONALIZACION,
  type CargoOficial,
  type GradoAcademico,
} from "./cargos";
import {
  empleados,
  esHijo,
  formatoMoneda,
  nombreCompleto,
  normalizarTexto,
  type Empleado,
  type TipoNomina,
} from "./empleados";

export const meses = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

export const anios = [2025, 2026, 2027] as const;
export type Quincena = 1 | 2;
export type EstadoNomina = "Procesada" | "En curso" | "Pendiente";

export interface ConceptoNomina {
  codigo: string;
  descripcion: string;
  tipo: "asignacion" | "deduccion";
  monto: number;
}

/**
 * Fila oficial de la planilla de nómina.
 * Los campos `asignaciones`, `deducciones` y `neto` se conservan como alias
 * para compatibilidad con el dashboard y los historial de movimientos.
 *
 * Precisión decimal: los conceptos se calculan con su valor exacto y cada
 * monto se cierra a 2 decimales una sola vez, al presentarlo o persistirlo.
 * Ningún total se construye sumando conceptos redondeados por separado.
 */
export interface CalculoNomina {
  empleado: Empleado;
  cedula: string;
  primerNombre: string;
  primerApellido: string;
  fechaIngreso: string;
  cargo: string;
  sueldoBase: number;
  /** Monto quincenal (Sueldo Base / 2). */
  quincena: number;
  quincenaNumero: Quincena;
  /** Prima de profesionalización de la quincena (monto mensual / 2). */
  primaProfesionalizacion: number;
  /** Prima de antigüedad de la quincena (monto mensual / 2). */
  primaAntiguedad: number;
  /** Prima por hijo: cantidad de hijos × 6,25, completa en la quincena. */
  primaPorHijo: number;
  /** Total de asignaciones quincenales: Quincena + primas quincenales. */
  montoAOtorgar: number;
  /** Equivalente mensual: Monto a Otorgar × 2. */
  pagoMensual: number;
  sso: number;
  pje: number;
  faov: number;
  /** T.S.S.: 3% del Pago Mensual sin la prima de profesionalización. */
  tss: number;
  totalDed: number;
  montoAPagar: number;
  // Aliases de compatibilidad
  asignaciones: number;
  deducciones: number;
  neto: number;
  conceptos: ConceptoNomina[];
}

export interface RegistroNomina {
  id: string;
  periodo: string;
  empleados: number;
  monto: string;
  fechaPago: string;
  estado: EstadoNomina;
}

export const redondear = (valor: number) => Math.round(valor * 100) / 100;

/**
 * Porcentajes de ley (planilla impresa de la Alcaldía): F.A.O.V. 1%
 * sobre el Pago Mensual completo y T.S.S. 3% sobre el Pago Mensual SIN
 * la prima de profesionalización — nunca sobre el sueldo base solo.
 * S.S.O. y P.I.E. no aparecen aquí porque son montos fijos por cargo
 * (ver `cargosOficiales` en `lib/cargos.ts`).
 */
export const PORCENTAJES_DEDUCCION = {
  faov: 0.01,
  tss: 0.03,
} as const;

/**
 * S.S.O. y P.I.E. para cargos sin escala fija (nuevos, pendientes o sin
 * registro en `cargosOficiales`): porcentaje sobre el sueldo base ingresado.
 * Los cargos oficiales conservan sus montos fijos.
 */
export const PORCENTAJES_SIN_ESCALA = {
  sso: 0.02,
  pje: 0.005,
} as const;

/**
 * [Ajuste 2026-12-18 · criterio de lookup de S.S.O./P.I.E.]
 *
 * Regla de la planilla oficial (caso Zulay A. Silva Peña, C.I. 14.872.096:
 * cargo "Coordinador", sueldo 336,00 → S.S.O. 6,20 / P.I.E. 0,39, fila de
 * la escala del sueldo, no la del nombre del cargo): los montos fijos de
 * S.S.O./P.I.E. corresponden a la FILA DE ESCALA del sueldo real.
 *
 * Resolución en orden:
 *   1. Fila del nombre de cargo, si su sueldo coincide con el real
 *      (Director 376 y Auditoría 376 tienen S.S.O. distintos y se
 *      resuelven correctamente por nombre+sueldo).
 *   2. Si no coincide: fila por sueldo exacto, SOLO si todas las filas
 *      con ese sueldo comparten los mismos S.S.O./P.I.E. (sin ambigüedad).
 *   3. Respaldo conservador: fila del nombre de cargo (criterio original).
 *
 * Los cargos PENDIENTES y los que no existen en la escala NO pasan por
 * aquí: conservan el 2% / 0,5% de `PORCENTAJES_SIN_ESCALA`.
 *
 * REVERSIBILIDAD: para volver al criterio anterior (solo nombre de cargo),
 * eliminar esta función y usar de nuevo `cargo.sso` / `cargo.pje` directos
 * en `calcularNomina`.
 */
function escalaDeducciones(
  filaNombre: CargoOficial | undefined,
  sueldoBase: number,
): CargoOficial | undefined {
  // Cargos pendientes o ausentes de la escala: comportamiento intacto.
  if (!filaNombre || filaNombre.pendiente === true) return filaNombre;

  // 1) El nombre coincide con el sueldo real: se usa tal cual.
  if (filaNombre.sueldoBase === sueldoBase) return filaNombre;

  // 2) Fila por sueldo exacto, solo si es unívoca (mismos S.S.O./P.I.E.
  //    en todas las filas con ese sueldo). El 376 compartido entre
  //    Director (6,94) y Auditoría (6,42) no pasa por aquí: es ambiguo.
  //    La vista `readonly CargoOficial[]` expone el campo opcional
  //    `pendiente` en todas las filas de la escala.
  const filasSueldo = (cargosOficiales as readonly CargoOficial[]).filter(
    (fila) => fila.pendiente !== true && fila.sueldoBase === sueldoBase,
  );
  if (filasSueldo.length > 0) {
    const primera = filasSueldo[0];
    const univoca = filasSueldo.every(
      (fila) => fila.sso === primera.sso && fila.pje === primera.pje,
    );
    if (univoca) return primera;
  }

  // 3) Respaldo conservador: fila del nombre (criterio original).
  return filaNombre;
}

/** Monto fijo entregado por cada hijo registrado en la carga familiar. */
export const PRIMA_POR_HIJO = 6.25;

/** Antigüedad: 1% por año (en la alcaldía + en otras instituciones), tope del 30% del sueldo base. */
export const PORCENTAJE_ANTIGUEDAD_POR_ANIO = 0.01;
export const PORCENTAJE_ANTIGUEDAD_MAXIMO = 0.3;

/** Parsea una fecha dd/mm/aaaa de forma segura. */
function parsearFecha(fecha: string): Date | null {
  const partes = fecha.split("/").map(Number);
  if (partes.length !== 3 || partes.some((n) => Number.isNaN(n))) return null;
  const [dia, mes, anio] = partes;
  return new Date(anio, mes - 1, dia);
}

/** Años cumplidos entre una fecha dd/mm/aaaa y la fecha de referencia. */
function aniosCumplidos(fecha: string, referencia: Date): number {
  const inicio = parsearFecha(fecha);
  if (!inicio) return 0;
  let anios = referencia.getFullYear() - inicio.getFullYear();
  if (
    referencia.getMonth() < inicio.getMonth() ||
    (referencia.getMonth() === inicio.getMonth() &&
      referencia.getDate() < inicio.getDate())
  ) {
    anios -= 1;
  }
  return Math.max(0, anios);
}

/**
 * Los empleados de "Comisión de servicio" no forman parte de la planilla
 * quincenal: no se calculan, no se incluyen en los totales ni generan
 * pagos ni recibos de este período. Siguen visibles en Personal.
 */
export function excluidoDeNomina(empleado: Empleado): boolean {
  return normalizarTexto(empleado.tipoNomina ?? "") === "comision de servicio";
}

/**
 * Calcula la planilla quincenal siguiendo el formato oficial:
 * - Sueldo Base: monto mensual según el cargo (catálogo oficial en Bs.).
 * - Quincena: exactamente el 50% del sueldo base.
 * - Profesionalización y Antigüedad: se calculan sobre el salario
 *   mensual y se otorgan por su mitad en la planilla quincenal
 *   (`monto_mensual / 2`; ej.: 348 × 1% = 3,48 → 1,74).
 * - Prima por Hijo: beneficio FIJO por cada hijo registrado
 *   (`cantidad de hijos × 6,25`); se otorga COMPLETA en cada quincena,
 *   sin prorrateo (ej.: 2 hijos → Bs. 12,50, no 6,25).
 * - Monto a Otorgar: total de asignaciones de la quincena
 *   (Quincena + primas; nunca el sueldo base mensual completo).
 * - Pago Mensual: espejo mensual de la quincena (`Monto a Otorgar × 2`).
 *   La Prima por Hijo, que se paga completa en cada quincena, se refleja
 *   duplicada en este equivalente mensual. Es la base de los
 *   porcentajes de ley (F.A.O.V. y T.S.S.).
 * - Deducciones: S.S.O. y P.I.E. fijos por cargo; F.A.O.V. 1% del
 *   Pago Mensual completo; T.S.S. 3% del Pago Mensual SIN la prima de
 *   profesionalización (ej.: pago 464,93 con prof 87,00 → T.S.S.
 *   3% × 377,93 = 11,34).
 * - Monto a Pagar: neto de la quincena (Monto a Otorgar − Total Ded.).
 *
 * Precisión decimal (planilla impresa): ningún concepto se redondea de forma
 * aislada antes de sumar. Quincena, primas y deducciones se manejan con su
 * valor exacto y cada total se cierra a 2 decimales una sola vez, al
 * presentarlo o persistirlo.
 */
export function calcularNomina(
  lista: Empleado[],
  quincena: Quincena,
  fechaReferencia: Date = new Date(),
): CalculoNomina[] {
  return lista.filter((empleado) => !excluidoDeNomina(empleado)).map((empleado) => {
    const cargo = cargoOficial(empleado.cargo);
    // El sueldo real del backend (`empleados.sueldo_base`) tiene prioridad;
    // la escala oficial del catálogo solo se usa como respaldo.
    const sueldoBaseExacto = empleado.sueldoBase || cargo?.sueldoBase || 0;

    const porcentajeProfesionalizacion =
      PORCENTAJES_PROFESIONALIZACION[
        empleado.gradoAcademico as GradoAcademico
      ] ?? 0;
    const aniosServicio = aniosCumplidos(empleado.fechaIngreso, fechaReferencia);
    // Antigüedad total reconocida = años en la alcaldía + años reconocidos
    // en otras instituciones (confirmado por el ingeniero). Se suman ANTES
    // del porcentaje y del tope del 30%.
    const aniosOtrasInstituciones = Math.max(
      0,
      Math.floor(Number(empleado.antiguedadOtras) || 0),
    );
    const aniosTotales = aniosServicio + aniosOtrasInstituciones;
    const porcentajeAntiguedad = Math.min(
      aniosTotales * PORCENTAJE_ANTIGUEDAD_POR_ANIO,
      PORCENTAJE_ANTIGUEDAD_MAXIMO,
    );
    const cantidadHijos = empleado.cargaFamiliar.filter(esHijo).length;

    // ── Conceptos exactos (sin redondeo intermedio) ────────────────────────
    const quincenaExacta = sueldoBaseExacto / 2;

    // Montos mensuales de referencia, calculados sobre el sueldo base.
    const primaProfesionalizacionMensualExacta =
      sueldoBaseExacto * porcentajeProfesionalizacion;
    const primaAntiguedadMensualExacta =
      sueldoBaseExacto * porcentajeAntiguedad;

    // Prorrateo quincenal institucional de las primas salariales:
    // Profesionalización y Antigüedad se asignan por su mitad.
    const primaProfesionalizacionExacta =
      primaProfesionalizacionMensualExacta / 2;
    const primaAntiguedadExacta = primaAntiguedadMensualExacta / 2;

    // Prima por Hijo: beneficio FIJO por hijo registrado
    // (cantidad × 6,25). Se otorga COMPLETA en cada quincena,
    // sin prorrateo (2 hijos → 12,50).
    const primaPorHijoExacta = cantidadHijos * PRIMA_POR_HIJO;

    // ── Totales exactos ──────────────────────────────────────────────────
    // Monto a Otorgar: suma exacta de las asignaciones de la quincena.
    const montoOtorgarExacto =
      quincenaExacta +
      primaProfesionalizacionExacta +
      primaAntiguedadExacta +
      primaPorHijoExacta;

    // Pago Mensual: espejo mensual de la quincena (Monto a Otorgar × 2).
    // Es la base de F.A.O.V. (1%) y T.S.S. (3%). Para empleados sin
    // hijos coincide exactamente con Sueldo + primas mensuales, por lo
    // que sus recibos no cambian; con hijos, la prima completa que se
    // paga en cada quincena se refleja duplicada aquí, como en la
    // nómina real (ej.: otorgar 78,15 → pago mensual 156,30).
    const pagoMensualExacto = montoOtorgarExacto * 2;

    // Deducciones exactas: S.S.O./P.I.E. por fila de escala y porcentajes
    // de ley (planilla impresa). Desde el ajuste 2026-12-18, la fila se
    // resuelve con `escalaDeducciones`: primero por sueldo real (regla de
    // la planilla oficial, caso Zulay 336 → 6,20/0,39) y el nombre del
    // cargo queda como respaldo. La T.S.S. se calcula sobre el Pago
    // Mensual SIN la prima de profesionalización (regla confirmada con
    // las planillas reales de casos con prima: Julio y Delia); para
    // empleados sin prima ambas bases coinciden.
    const filaEscala = escalaDeducciones(cargo, sueldoBaseExacto);
    const sinEscalaFija = !filaEscala || filaEscala.pendiente === true;
    const ssoExacto = sinEscalaFija
      ? sueldoBaseExacto * PORCENTAJES_SIN_ESCALA.sso
      : filaEscala.sso;
    const pjeExacto = sinEscalaFija
      ? sueldoBaseExacto * PORCENTAJES_SIN_ESCALA.pje
      : filaEscala.pje;
    const faovExacto = pagoMensualExacto * PORCENTAJES_DEDUCCION.faov;
    const tssExacto =
      (pagoMensualExacto - primaProfesionalizacionMensualExacta) *
      PORCENTAJES_DEDUCCION.tss;
    const totalDedExacto = ssoExacto + pjeExacto + faovExacto + tssExacto;

    // Neto exacto de la quincena.
    const montoAPagarExacto = montoOtorgarExacto - totalDedExacto;

    // ── Cierre: cada monto se redondea UNA sola vez, al presentarlo ──────
    const sueldoBase = redondear(sueldoBaseExacto);
    const montoQuincena = redondear(quincenaExacta);
    const primaProfesionalizacion = redondear(primaProfesionalizacionExacta);
    const primaAntiguedad = redondear(primaAntiguedadExacta);
    const primaPorHijo = redondear(primaPorHijoExacta);
    const montoAOtorgar = redondear(montoOtorgarExacto);
    const pagoMensual = redondear(pagoMensualExacto);
    const sso = redondear(ssoExacto);
    const pje = redondear(pjeExacto);
    const faov = redondear(faovExacto);
    const tss = redondear(tssExacto);
    const totalDed = redondear(totalDedExacto);
    const montoAPagar = redondear(montoAPagarExacto);

    // Alias de compatibilidad: total de asignaciones de la quincena.
    const asignaciones = montoAOtorgar;

    const conceptos: ConceptoNomina[] = [
      {
        codigo: "SUE-010",
        descripcion: "Sueldo base (quincena)",
        tipo: "asignacion",
        monto: montoQuincena,
      },
      {
        codigo: "PRO-020",
        descripcion: "Prima de profesionalización (quincenal)",
        tipo: "asignacion",
        monto: primaProfesionalizacion,
      },
      {
        codigo: "ANT-030",
        descripcion: "Prima de antigüedad (quincenal)",
        tipo: "asignacion",
        monto: primaAntiguedad,
      },
      {
        codigo: "HIJ-040",
        descripcion: "Prima por hijo (completa por cada hijo registrado)",
        tipo: "asignacion",
        monto: primaPorHijo,
      },
      { codigo: "SSO-050", descripcion: "S.S.O. (monto fijo por cargo)", tipo: "deduccion", monto: sso },
      { codigo: "PJE-060", descripcion: "P.I.E. (monto fijo por cargo)", tipo: "deduccion", monto: pje },
      {
        codigo: "FAO-070",
        descripcion: `F.A.O.V. (${Math.round(PORCENTAJES_DEDUCCION.faov * 100)}% del pago mensual)`,
        tipo: "deduccion",
        monto: faov,
      },
      {
        codigo: "TSS-080",
        descripcion: `T.S.S. (${Math.round(PORCENTAJES_DEDUCCION.tss * 100)}% del pago mensual sin profesionalización)`,
        tipo: "deduccion",
        monto: tss,
      },
    ];

    return {
      empleado,
      cedula: empleado.cedula,
      primerNombre: empleado.nombres.split(" ")[0] ?? empleado.nombres,
      primerApellido: empleado.apellidos.split(" ")[0] ?? empleado.apellidos,
      fechaIngreso: empleado.fechaIngreso,
      cargo: empleado.cargo,
      sueldoBase,
      quincena: montoQuincena,
      quincenaNumero: quincena,
      primaProfesionalizacion,
      primaAntiguedad,
      primaPorHijo,
      montoAOtorgar,
      pagoMensual,
      sso,
      pje,
      faov,
      tss,
      totalDed,
      montoAPagar,
      asignaciones,
      deducciones: totalDed,
      neto: montoAPagar,
      conceptos,
    };
  });
}

export function periodoLabel(mes: string, anio: number, quincena: Quincena): string {
  return `${mes} ${anio} · ${quincena}ª quincena`;
}

/**
 * Número de recibo legible para pantalla, PDF y correo: RP-AAAAMM-Q-cédula.
 * Se arma con el período y la cédula, nunca con el UUID interno de la BD.
 */
export function numeroRecibo(cedula: string | null | undefined, periodo: string): string {
  const coincidencia = /^(\S+) (\d{4}) · ([12])ª quincena$/.exec(periodo);
  const mes = coincidencia
    ? String(meses.indexOf(coincidencia[1] as (typeof meses)[number]) + 1).padStart(2, "0")
    : "00";
  const anio = coincidencia ? coincidencia[2] : "0000";
  const quincena = coincidencia ? coincidencia[3] : "0";
  const documento = String(cedula ?? "").replace(/\D/g, "") || "SIN-CEDULA";
  return `RP-${anio}${mes}-${quincena}Q-${documento}`;
}

export function fechaCorte(anio: number, mes: string, quincena: Quincena): string {
  const mesNumero = String(meses.indexOf(mes as (typeof meses)[number]) + 1).padStart(2, "0");
  const dia = quincena === 1 ? "15" : "28";
  return `${dia}/${mesNumero}/${anio}`;
}

export const empleadosActivos = empleados.filter((e) => e.estado === "Activo");

export const nominasHistorial: RegistroNomina[] = [
  {
    id: "NOM-2026-11-2",
    periodo: "Noviembre 2026 · 2ª quincena",
    empleados: 248,
    monto: "Bs. 1.284.560,00",
    fechaPago: "15/11/2026",
    estado: "Procesada",
  },
  {
    id: "NOM-2026-11-1",
    periodo: "Noviembre 2026 · 1ª quincena",
    empleados: 246,
    monto: "Bs. 1.271.930,00",
    fechaPago: "31/10/2026",
    estado: "Procesada",
  },
  {
    id: "NOM-2026-10-2",
    periodo: "Octubre 2026 · 2ª quincena",
    empleados: 244,
    monto: "Bs. 1.268.410,00",
    fechaPago: "15/10/2026",
    estado: "Procesada",
  },
  {
    id: "NOM-2026-12-BV",
    periodo: "Diciembre 2026 · Bono vacacional",
    empleados: 38,
    monto: "Bs. 214.700,00",
    fechaPago: "20/12/2026",
    estado: "En curso",
  },
  {
    id: "NOM-2026-12-1",
    periodo: "Diciembre 2026 · 1ª quincena",
    empleados: 0,
    monto: "—",
    fechaPago: "15/12/2026",
    estado: "Pendiente",
  },
];

export { formatoMoneda, nombreCompleto, empleados };
