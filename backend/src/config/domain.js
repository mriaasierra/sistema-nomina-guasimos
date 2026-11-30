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
   * Prorrateo de la planilla quincenal: Profesionalización, Antigüedad e
   * Hijo se calculan sobre el salario mensual pero se otorgan por su mitad
   * en cada quincena (valor quincenal = monto mensual / 2).
   * Ej.: Sueldo 348,00 con 1% de antigüedad → 3,48 mensual → 1,74 quincenal.
   */
  prorrateoQuincenal: 0.5,

  /**
   * Deducciones de ley sobre el Pago Mensual (planilla impresa de la
   * Alcaldía), nunca sobre el sueldo base solo:
   * F.A.O.V. 1% (ej.: pago 351,48 → 3,5148 → cierre 3,51) y
   * T.S.S. 3% (ej.: pago 351,48 → 10,5444 → cierre 10,54).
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
