"use strict";

const createCrudController = require("./crudController");
const asyncHandler = require("../middlewares/asyncHandler");
const { HttpError } = require("../utils/httpError");
const { ok } = require("../utils/response");
const PagoHistorial = require("../models/pagoHistorial.model");
const NominaPeriodo = require("../models/nominaPeriodo.model");
const Empleado = require("../models/empleado.model");
const TipoNomina = require("../models/tipoNomina.model");
const {
  RE_CORREO,
  smtpConfigurado,
  enviarCorreo,
  construirCorreoRecibo,
} = require("../services/mail.service");

const MESES = [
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
];

const base = createCrudController(PagoHistorial, {
  requiredOnCreate: [
    "empleado_id",
    "periodo_id",
    "sueldo_base_historico",
  ],
});

/** Etiqueta legible del periodo a partir de la fila de `nominas_periodos`. */
function etiquetaPeriodo(periodo) {
  const anio = Number(periodo.anio) || new Date().getFullYear();
  const nombreMes = MESES[(Number(periodo.mes) || 1) - 1] ?? "—";
  const quincena = Number(periodo.quincena) === 2 ? "2ª" : "1ª";
  return `${nombreMes} ${anio} · ${quincena} quincena`;
}

/**
 * Reconstruye el payload del recibo a partir de un pago almacenado
 * (`pagos_historial`), usando su `desglose_calculo` y el snapshot del
 * empleado, con los mismos nombres de campo que espera la plantilla.
 */
function reciboDesdePago(pago, periodo) {
  const desglose = pago.desglose_calculo || {};
  const snapshot = pago.empleado_snapshot || {};
  const sueldo = Number(pago.sueldo_base_historico) || 0;
  const otorgado = Number(pago.total_asignaciones) || 0;

  return {
    periodo: etiquetaPeriodo(periodo),
    fecha_ingreso: snapshot.fecha_ingreso ?? null,
    cargo: snapshot.cargo ?? null,
    quincena: sueldo / 2,
    prima_profesionalizacion: Number(desglose.primaProfesionalizacion) || 0,
    prima_antiguedad: Number(desglose.primaAntiguedad) || 0,
    prima_por_hijo: Number(desglose.primaPorHijo) || 0,
    monto_a_otorgar: otorgado,
    pago_mensual: redondear(otorgado * 2),
    sso: Number(desglose.sso) || 0,
    pje: Number(desglose.pje) || 0,
    faov: Number(desglose.faov) || 0,
    tss: Number(desglose.tss) || 0,
    total_deducciones: Number(pago.total_deducciones) || 0,
    monto_a_pagar: Number(pago.neto_pagado) || 0,
  };
}

function redondear(valor) {
  return Math.round((Number(valor) || 0) * 100) / 100;
}

module.exports = {
  ...base,

  listByEmpleado: asyncHandler(async (req, res) => {
    const { rows, total, limit, offset } = await PagoHistorial.findByEmpleado(
      req.params.empleadoId,
      req.query,
    );
    return ok(res, rows, { total, limit, offset });
  }),

  listByPeriodo: asyncHandler(async (req, res) => {
    const { rows, total, limit, offset } = await PagoHistorial.findByPeriodo(
      req.params.periodoId,
      req.query,
    );
    return ok(res, rows, { total, limit, offset });
  }),

  /**
   * Guard del alta de pagos: un empleado de "Comisión de servicio" no
   * pertenece a la planilla quincenal, así que no puede generar un pago
   * del período. Se rechaza con 400 antes de llegar a la creación.
   */
  excluirComision: asyncHandler(async (req, res, next) => {
    const empleadoId = req.body && req.body.empleado_id;
    if (!empleadoId) return next();

    const empleado = await Empleado.findById(empleadoId);
    if (!empleado || !empleado.tipo_nomina_id) return next();

    const tipo = await TipoNomina.findById(empleado.tipo_nomina_id);
    if (tipo && tipo.codigo === "COMISION_SERVICIO") {
      throw new HttpError(
        400,
        "El empleado pertenece a Comisión de servicio y no se incluye en la nómina quincenal.",
      );
    }
    return next();
  }),

  /**
   * Envía el recibo de pago de un empleado a su correo registrado.
   *
   * El cuerpo trae el desglose cerrado de la planilla (montos a 2
   * decimales); el empleado se busca en la base para garantizar que el
   * destinatario sea el correo registrado y no uno suministrado por el
   * cliente. Sin correo (o con correo inválido) responde 400.
   */
  enviarRecibo: asyncHandler(async (req, res) => {
    const recibo = req.body || {};

    const empleado = await Empleado.findById(recibo.empleado_id);
    if (!empleado) {
      throw new HttpError(404, "Empleado no encontrado");
    }

    const nombre = `${empleado.nombres} ${empleado.apellidos}`.trim();
    const correo = String(empleado.correo ?? "").trim();

    if (!correo) {
      throw new HttpError(
        400,
        `${nombre} (C.I. ${empleado.cedula || "no registrada"}) no posee correo electrónico registrado. Actualice su ficha en el módulo de Personal.`,
      );
    }
    if (!RE_CORREO.test(correo)) {
      throw new HttpError(
        400,
        `${nombre} tiene un correo registrado inválido ("${correo}"). Corríjalo en el módulo de Personal.`,
      );
    }

    if (!smtpConfigurado()) {
      throw new HttpError(
        503,
        "Servicio de correo no configurado. Defina SMTP_HOST, SMTP_USER y SMTP_PASS en el archivo .env del backend.",
      );
    }

    const { subject, html, text } = construirCorreoRecibo(empleado, recibo);
    const { messageId } = await enviarCorreo({ to: correo, subject, html, text });

    return ok(res, {
      destinatario: correo,
      empleado: nombre,
      periodo: recibo.periodo,
      monto_neto: recibo.monto_a_pagar,
      mensaje: `Recibo de pago enviado a ${correo}`,
      message_id: messageId,
    });
  }),

  /**
   * Envío por lote: recorre los pagos registrados de un periodo y envía
   * cada recibo a su empleado de forma SECUENCIAL y controlada, con
   * manejo de errores por destinatario: un fallo no tumba el lote y la
   * respuesta detalla enviados y fallidos.
   * Body: { "periodo_id": "<uuid>" }
   */
  enviarRecibosLote: asyncHandler(async (req, res) => {
    const { periodo_id: periodoId } = req.body || {};

    const periodo = await NominaPeriodo.findById(periodoId);
    if (!periodo) {
      throw new HttpError(404, "Periodo de nómina no encontrado");
    }

    if (!smtpConfigurado()) {
      throw new HttpError(
        503,
        "Servicio de correo no configurado. Defina SMTP_HOST, SMTP_USER y SMTP_PASS en el archivo .env del backend.",
      );
    }

    const { rows: pagos } = await PagoHistorial.findByPeriodo(periodoId, {
      limit: 500,
    });
    const activos = pagos.filter((pago) => !pago.anulado);

    const resultados = [];
    let enviados = 0;
    let fallidos = 0;

    // Iteración controlada: un recibo a la vez (sin saturar el SMTP),
    // con try/catch por destinatario para que un error no cancele el resto.
    for (const pago of activos) {
      const empleado = await Empleado.findById(pago.empleado_id);
      const nombre = empleado
        ? `${empleado.nombres} ${empleado.apellidos}`.trim()
        : "Empleado eliminado";
      const correo = String(empleado?.correo ?? "").trim();

      if (!empleado || !correo || !RE_CORREO.test(correo)) {
        fallidos += 1;
        resultados.push({
          empleado: nombre,
          destinatario: correo || null,
          estado: "fallido",
          error: !empleado
            ? "Empleado no encontrado"
            : "Sin correo electrónico registrado (o inválido)",
        });
        continue;
      }

      try {
        const recibo = reciboDesdePago(pago, periodo);
        const { subject, html, text } = construirCorreoRecibo(empleado, recibo);
        await enviarCorreo({ to: correo, subject, html, text });
        enviados += 1;
        resultados.push({
          empleado: nombre,
          destinatario: correo,
          estado: "enviado",
        });
      } catch (error) {
        fallidos += 1;
        resultados.push({
          empleado: nombre,
          destinatario: correo,
          estado: "fallido",
          error: error.message,
        });
      }
    }

    return ok(res, {
      periodo: etiquetaPeriodo(periodo),
      periodo_id: periodo.id,
      total_pagos: activos.length,
      enviados,
      fallidos,
      resultados,
      mensaje: `Lote procesado: ${enviados} recibo(s) enviado(s), ${fallidos} fallido(s) de ${activos.length} pago(s).`,
    });
  }),
};
