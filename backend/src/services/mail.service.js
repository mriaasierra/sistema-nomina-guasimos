"use strict";

/**
 * Envío de recibos de nómina por correo con nodemailer (SMTP).
 * Funciona igual en local y en Vercel (serverless): el transporte se
 * crea por envío, sin estado persistente, y con timeouts explícitos
 * para que ninguna petición quede colgada en "Connection timeout".
 */

const nodemailer = require("nodemailer");
const env = require("../config/env");
const { HttpError } = require("../utils/httpError");

/** Correo electrónico con formato aceptable. */
const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Formato institucional de montos: Bs. 1.234,56 */
function formatoMoneda(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "Bs. 0,00";
  const [enteros, decimales] = Math.abs(numero).toFixed(2).split(".");
  const conSeparadores = enteros.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const signo = numero < 0 ? "-" : "";
  return `Bs. ${signo}${conSeparadores},${decimales}`;
}

function escapearHTML(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Transporte SMTP con timeouts explícitos (en milisegundos) para que
 * ningún envío bloquee la petición indefinidamente — ni en local ni en
 * el entorno serverless de Vercel:
 *   connectionTimeout → máximo para establecer la conexión TCP.
 *   greetingTimeout   → máximo esperando el saludo del servidor.
 *   socketTimeout     → máximo de inactividad sobre el socket abierto.
 */
const TIMEOUTS_TRANSPORTE = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 12_000,
};

/** ¿El backend tiene credenciales SMTP suficientes para enviar correo? */
function smtpConfigurado() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

/** Remitente institucional; si se omite SMTP_FROM se usa SMTP_USER. */
function remitente() {
  return env.smtp.from || env.smtp.user;
}

/**
 * Envía un correo HTML+texto con nodemailer.
 * El transporte se crea por envío (sin estado persistente, apto para
 * serverless) y con los timeouts de `TIMEOUTS_TRANSPORTE`.
 * Lanza HttpError(503) si el SMTP no está configurado y HttpError(502)
 * si el envío falla, con mensajes claros para el frontend.
 */
async function enviarCorreo({ to, subject, html, text }) {
  if (!smtpConfigurado()) {
    throw new HttpError(
      503,
      "Servicio de correo no configurado. Defina SMTP_HOST, SMTP_USER y SMTP_PASS en el archivo .env del backend.",
    );
  }

  const transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: { user: env.smtp.user, pass: env.smtp.pass },
    ...TIMEOUTS_TRANSPORTE,
  });

  try {
    const info = await transporter.sendMail({
      from: remitente(),
      to,
      subject,
      html,
      text,
    });
    return { destinatario: to, messageId: info.messageId };
  } catch (error) {
    const esTimeout =
      error.message &&
      (error.message.includes("timed out") ||
        error.message.includes("Greeting never received"));
    // nodemailer a veces deja `message` vacío y el detalle va en `code`.
    const detalle =
      error.message ||
      [error.code, error.command].filter(Boolean).join(" · ") ||
      "error de conexión con el servidor de correo";
    throw new HttpError(
      esTimeout ? 504 : 502,
      esTimeout
        ? `El servidor de correo no respondió a tiempo (límite de ${TIMEOUTS_TRANSPORTE.connectionTimeout / 1000} s). Intente nuevamente.`
        : `No se pudo enviar el correo a ${to}: ${detalle}`,
    );
  }
}

/**
 * Genera el correo institucional con el desglose completo del recibo
 * de pago, coherente con los montos cerrados de la planilla.
 *
 * `empleado` es la fila de `empleados` (buscada en la base) y `recibo`
 * el payload enviado por el frontend con los montos del período.
 */
function numeroRecibo(cedula, periodo) {
  const coincidencia = /^(\S+) (\d{4}) · ([12])ª quincena$/.exec(periodo);
  const meses = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  const mes = coincidencia
    ? String(meses.indexOf(coincidencia[1]) + 1).padStart(2, "0")
    : "00";
  const anio = coincidencia ? coincidencia[2] : "0000";
  const quincena = coincidencia ? coincidencia[3] : "0";
  const documento = String(cedula ?? "").replace(/\D/g, "") || "SIN-CEDULA";
  return `RP-${anio}${mes}-${quincena}Q-${documento}`;
}

function construirCorreoRecibo(empleado, recibo) {
  const nombre = `${empleado.nombres} ${empleado.apellidos}`.trim();
  const periodo = String(recibo.periodo ?? "Período de nómina");
  const numero = numeroRecibo(empleado.cedula, periodo);

  const filas = (conceptos) => conceptos
    .map(
      ([concepto, monto]) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#374151;">${escapearHTML(concepto)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;color:#111827;">${formatoMoneda(monto)}</td>
      </tr>`,
    )
    .join("");

  const asignaciones = filas([
    ["Sueldo base (quincena)", recibo.quincena],
    ["Prima de profesionalización", recibo.prima_profesionalizacion],
    ["Prima de antigüedad", recibo.prima_antiguedad],
    ["Prima por hijo", recibo.prima_por_hijo],
  ]);

  const deducciones = filas([
    ["S.S.O.", recibo.sso],
    ["P.I.E.", recibo.pje],
    ["F.A.O.V. (1% del pago mensual)", recibo.faov],
    ["T.S.S. (3% del pago mensual sin profesionalización)", recibo.tss],
  ]);

  const html = `
<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:640px;margin:24px auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:#f97316;padding:20px 24px;color:#1e3a5f;">
      <p style="margin:0;font-size:15px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;">Alcaldía Bolivariana del Municipio Guásimos</p>
      <p style="margin:6px 0 0;font-size:12px;color:#1e3a5f;">Dirección de Recursos Humanos · Departamento de Nómina</p>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 4px;font-size:18px;font-weight:bold;color:#111827;">Recibo de Pago · ${escapearHTML(periodo)}</p>
      <p style="margin:0 0 4px;font-size:12px;color:#6b7280;">N° ${escapearHTML(numero)}</p>
      <p style="margin:0 0 20px;font-size:13px;color:#6b7280;">Estimado(a) ${escapearHTML(nombre)}, a continuación se presenta el desglose de su pago correspondiente.</p>

      <p style="margin:0 0 8px;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;color:#c2410c;">Datos del trabajador</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
        <tr><td style="padding:4px 0;color:#6b7280;">Nombre completo</td><td style="padding:4px 0;text-align:right;font-weight:600;color:#111827;">${escapearHTML(nombre)}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;">Cédula de identidad</td><td style="padding:4px 0;text-align:right;font-weight:600;color:#111827;">${escapearHTML(empleado.cedula || "—")}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;">Cargo</td><td style="padding:4px 0;text-align:right;font-weight:600;color:#111827;">${escapearHTML(recibo.cargo ?? "—")}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;">Fecha de ingreso</td><td style="padding:4px 0;text-align:right;font-weight:600;color:#111827;">${escapearHTML(recibo.fecha_ingreso ?? "—")}</td></tr>
      </table>

      <p style="margin:0 0 8px;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;color:#c2410c;">Asignaciones de la quincena</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px;">${asignaciones}</table>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
        <tr>
          <td style="padding:10px 12px;background:#fff7ed;font-weight:bold;color:#111827;">Monto a Otorgar</td>
          <td style="padding:10px 12px;background:#fff7ed;text-align:right;font-weight:bold;color:#111827;">${formatoMoneda(recibo.monto_a_otorgar)}</td>
        </tr>
        <tr>
          <td style="padding:6px 12px;color:#6b7280;font-size:12px;">Pago mensual equivalente</td>
          <td style="padding:6px 12px;text-align:right;color:#6b7280;font-size:12px;">${formatoMoneda(recibo.pago_mensual)}</td>
        </tr>
      </table>

      <p style="margin:0 0 8px;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;color:#c2410c;">Deducciones</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px;">${deducciones}</table>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:24px;">
        <tr>
          <td style="padding:10px 12px;background:#f9fafb;font-weight:bold;color:#111827;">Total Deducciones</td>
          <td style="padding:10px 12px;background:#f9fafb;text-align:right;font-weight:bold;color:#111827;">${formatoMoneda(recibo.total_deducciones)}</td>
        </tr>
        <tr>
          <td style="padding:12px;border-top:3px solid #f97316;font-weight:bold;color:#c2410c;">MONTO A PAGAR (NETO)</td>
          <td style="padding:12px;border-top:3px solid #f97316;text-align:right;font-size:18px;font-weight:bold;color:#c2410c;">${formatoMoneda(recibo.monto_a_pagar)}</td>
        </tr>
      </table>

      <p style="margin:0;font-size:11px;color:#9ca3af;line-height:1.6;">
        Este correo fue generado automáticamente por el Sistema de Nómina de la Alcaldía Bolivariana del Municipio Guásimos.
        Si considera que algún dato es incorrecto, contacte a la Dirección de Recursos Humanos.
      </p>
    </div>
  </div>
</body>
</html>`;

  const text = [
    "Alcaldía Bolivariana del Municipio Guásimos",
    "Dirección de Recursos Humanos · Departamento de Nómina",
    "",
    `RECIBO DE PAGO · ${periodo}`,
    `N° ${numero}`,
    `Empleado: ${nombre} · C.I. ${empleado.cedula || "no registrada"}`,
    "",
    "ASIGNACIONES DE LA QUINCENA",
    `Sueldo base (quincena): ${formatoMoneda(recibo.quincena)}`,
    `Prima de profesionalización: ${formatoMoneda(recibo.prima_profesionalizacion)}`,
    `Prima de antigüedad: ${formatoMoneda(recibo.prima_antiguedad)}`,
    `Prima por hijo: ${formatoMoneda(recibo.prima_por_hijo)}`,
    `Monto a Otorgar: ${formatoMoneda(recibo.monto_a_otorgar)}`,
    `Pago mensual equivalente: ${formatoMoneda(recibo.pago_mensual)}`,
    "",
    "DEDUCCIONES",
    `S.S.O.: ${formatoMoneda(recibo.sso)}`,
    `P.I.E.: ${formatoMoneda(recibo.pje)}`,
    `F.A.O.V.: ${formatoMoneda(recibo.faov)}`,
    `T.S.S.: ${formatoMoneda(recibo.tss)}`,
    `Total Deducciones: ${formatoMoneda(recibo.total_deducciones)}`,
    "",
    `MONTO A PAGAR (NETO): ${formatoMoneda(recibo.monto_a_pagar)}`,
  ].join("\n");

  return {
    subject: `Recibo de pago · ${periodo} · ${nombre}`,
    html,
    text,
  };
}

module.exports = {
  RE_CORREO,
  smtpConfigurado,
  enviarCorreo,
  construirCorreoRecibo,
};
