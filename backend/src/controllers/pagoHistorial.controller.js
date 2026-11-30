"use strict";

const createCrudController = require("./crudController");
const asyncHandler = require("../middlewares/asyncHandler");
const { HttpError } = require("../utils/httpError");
const { ok } = require("../utils/response");
const PagoHistorial = require("../models/pagoHistorial.model");
const Empleado = require("../models/empleado.model");
const {
  RE_CORREO,
  correoConfigurado,
  enviarCorreo,
  construirCorreoRecibo,
} = require("../services/mail.service");

const base = createCrudController(PagoHistorial, {
  requiredOnCreate: [
    "empleado_id",
    "periodo_id",
    "sueldo_base_historico",
  ],
});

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
        `${nombre} (C.I. ${empleado.cedula}) no posee correo electrónico registrado. Actualice su ficha en el módulo de Personal.`,
      );
    }
    if (!RE_CORREO.test(correo)) {
      throw new HttpError(
        400,
        `${nombre} tiene un correo registrado inválido ("${correo}"). Corríjalo en el módulo de Personal.`,
      );
    }

    if (!correoConfigurado()) {
      throw new HttpError(
        503,
        "Servicio de correo no configurado. Defina MAIL_PROVIDER, RESEND_API_KEY (o BREVO_API_KEY) y SMTP_FROM en el archivo .env del backend.",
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
};
