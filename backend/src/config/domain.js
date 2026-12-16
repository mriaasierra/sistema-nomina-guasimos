"use strict";

/**
 * Reglas de dominio compartidas por el backend.
 * Se documentan aquí para que controladores, validaciones y
 * consumidores de la API hablen el mismo idioma institucional.
 */
const domain = Object.freeze({
  /** Siglas institucionales oficiales: nunca "P.J.E.". */
  siglasInstitucionales: "P.I.E.",

  /** Prima por hijo: 6,25 Bs. mensuales, aditiva al salario del empleado. */
  primaPorHijo: 6.25,
  primaPorHijoMoneda: "Bs.",

  /**
   * Prorrateo de la planilla quincenal para las primas salariales:
   * Profesionalización y Antigüedad se calculan sobre el salario mensual
   * pero se otorgan por su mitad en cada quincena.
   * La Prima por Hijo NO se prorratea: es un beneficio fijo por hijo
   * (cantidad × 6,25) que se paga completo en cada quincena
   * (ej.: 2 hijos → Bs. 12,50).
   */
  prorrateoQuincenal: 0.5,

  /**
   * Deducciones de ley sobre el Pago Mensual (planilla impresa de la
   * Alcaldía): F.A.O.V. 1% sobre el Pago Mensual completo y T.S.S. 3%
   * sobre el Pago Mensual SIN la prima de profesionalización.
   * Ej.: pago 464,93 con prof. 87,00 → F.A.O.V. 4,65 · T.S.S. 11,34.
   */
  faovPagoMensual: 0.01,
  tssPagoMensual: 0.03,

  /** Los cargos se muestran en singular (Director, Coordinador, etc.). */
  cargosEnSingular: true,

  /**
   * Tasa BCV de respaldo cuando no hay conexión o registros vigentes.
   * El frontend muestra "Bs. 00,00" con el aviso correspondiente.
   */
  tasaBcvFallback: 0,
  tasaBcvFallbackTexto: "Bs. 00,00",
});

module.exports = domain;
