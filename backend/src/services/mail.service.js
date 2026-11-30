"use strict";

/* ============================================================
 * TRANSPORTE SMTP CON NODEMAILER — COMENTADO
 * ============================================================
 * Se comentó porque Render bloquea los puertos SMTP salientes
 * (25/465/587): el transporte quedaba colgado en "Connection
 * timeout" y la petición del frontend se quedaba en "Enviando…".
 *
 * Para reactivarlo en LOCAL (donde SMTP sí funciona):
 *   1. Descomente la línea `const nodemailer = require("nodemailer")`.
 *   2. Descomente `smtpConfigurado`, `remitente` y `enviarCorreoSMTP`.
 *   3. En `enviarCorreo`, reemplace la llamada a `enviarPorApi(...)`
 *      por `enviarCorreoSMTP(...)`.
 *   4. Configure SMTP_HOST / SMTP_PORT / SMTP_SECURE / SMTP_USER /
 *      SMTP_PASS / SMTP_FROM en el .env del backend.
 * ============================================================ */

// const nodemailer = require("nodemailer");

// /** ¿El backend tiene credenciales SMTP suficientes para enviar correo? */
// function smtpConfigurado() {
//   return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
// }

// function remitente() {
//   return env.smtp.from || env.smtp.user;
// }

// /**
//  * Envía un correo HTML+texto con nodemailer (SMTP directo).
//  * Lanza HttpError(503) si el SMTP no está configurado.
//  */
// async function enviarCorreoSMTP({ to, subject, html, text }) {
//   if (!smtpConfigurado()) {
//     throw new HttpError(
//       503,
//       "Servicio de correo no configurado. Defina SMTP_HOST, SMTP_USER y SMTP_PASS en el archivo .env del backend.",
//     );
//   }

//   const transporter = nodemailer.createTransport({
//     host: env.smtp.host,
//     port: env.smtp.port,
//     secure: env.smtp.secure,
//     auth: { user: env.smtp.user, pass: env.smtp.pass },
//   });

//   try {
//     const info = await transporter.sendMail({
//       from: remitente(),
//       to,
//       subject,
//       html,
//       text,
//     });
//     return { destinatario: to, messageId: info.messageId };
//   } catch (error) {
//     throw new HttpError(
//       502,
//       `No se pudo enviar el correo a ${to}: ${error.message}`,
//     );
//   }
// }
/* ============ FIN DEL TRANSPORTE SMTP COMENTADO ============ */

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
 * Envío transaccional por API HTTP (HTTPS + fetch), con timeout corto
 * para que la petición nunca cuelgue el frontend ("Enviando…").
 * Proveedor según `MAIL_PROVIDER`: 'resend' (default) o 'brevo'.
 */

/** ¿Hay credenciales de la API de correo y remitente configurados? */
function correoConfigurado() {
  if (!env.mail.from) return false;
  if (env.mail.provider === "brevo") return Boolean(env.mail.brevoApiKey);
  return Boolean(env.mail.resendApiKey);
}

/** Remitente institucional ("Nombre <correo@dominio>" o correo simple). */
function remitente() {
  return env.mail.from;
}

/** POST JSON con límite de espera: 504 al agotarse, 502 ante rechazo/error. */
async function postJson(url, headers, cuerpo) {
  const controlador = new AbortController();
  const temporizador = setTimeout(
    () => controlador.abort(),
    env.mail.timeoutMs,
  );

  try {
    const respuesta = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(cuerpo),
      signal: controlador.signal,
    });

    if (!respuesta.ok) {
      let detalle = `${respuesta.status} ${respuesta.statusText}`;
      try {
        const errorApi = await respuesta.json();
        detalle =
          errorApi.message ||
          (Array.isArray(errorApi.errors) && errorApi.errors[0]?.message) ||
          JSON.stringify(errorApi);
      } catch {
        /* respuesta sin cuerpo JSON: se conserva el statusText */
      }
      throw new HttpError(
        502,
        `La API de correo (${env.mail.provider}) rechazó el envío: ${detalle}`,
      );
    }

    return respuesta.json().catch(() => ({}));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.name === "AbortError") {
      throw new HttpError(
        504,
        `El envío del correo excedió el tiempo de espera de ${Math.round(
          env.mail.timeoutMs / 1000,
        )} s. Verifique la conectividad de la API de correo e intente nuevamente.`,
      );
    }
    throw new HttpError(
      502,
      `No se pudo conectar con la API de correo (${env.mail.provider}): ${error.message}`,
    );
  } finally {
    clearTimeout(temporizador);
  }
}

/** Resend → POST https://api.resend.com/emails (Authorization: Bearer). */
async function enviarPorResend({ to, subject, html, text }) {
  const datos = await postJson(
    "https://api.resend.com/emails",
    { Authorization: `Bearer ${env.mail.resendApiKey}` },
    { from: remitente(), to: [to], subject, html, text },
  );
  return { messageId: datos.id ?? null };
}

/** Divide "Nombre <correo@dom>" en las partes que exige Brevo. */
function separarRemitente(from) {
  const coincidencia = /^"?"([^"<]*?)"?\s*<([^>]+)>$/.exec(from.trim());
  if (coincidencia) {
    return {
      email: coincidencia[2].trim(),
      name: coincidencia[1].trim() || undefined,
    };
  }
  return { email: from.trim(), name: undefined };
}

/** Brevo → POST https://api.brevo.com/v3/smtp/email (header api-key). */
async function enviarPorBrevo({ to, subject, html, text }) {
  const { email, name } = separarRemitente(remitente());
  const datos = await postJson(
    "https://api.brevo.com/v3/smtp/email",
    { "api-key": env.mail.brevoApiKey },
    {
      sender: { email, ...(name ? { name } : {}) },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    },
  );
  return { messageId: datos.messageId ?? null };
}

/**
 * Envía el correo (mismo asunto/HTML/texto) por la API HTTP configurada.
 * Lanza HttpError(503) si no hay credenciales, 504 si excede el timeout
 * y 502 ante rechazo o fallo de red. Nunca queda pendiente indefinido.
 */
async function enviarCorreo({ to, subject, html, text }) {
  if (!correoConfigurado()) {
    throw new HttpError(
      503,
      "Servicio de correo no configurado. Defina MAIL_PROVIDER, RESEND_API_KEY (o BREVO_API_KEY) y SMTP_FROM en el archivo .env del backend.",
    );
  }

  const resultado =
    env.mail.provider === "brevo"
      ? await enviarPorBrevo({ to, subject, html, text })
      : await enviarPorResend({ to, subject, html, text });

  return { destinatario: to, messageId: resultado.messageId };
}

/**
 * Genera el correo institucional con el desglose completo del recibo
 * de pago, coherente con los montos cerrados de la planilla.
 *
 * `empleado` es la fila de `empleados` (buscada en la base) y `recibo`
 * el payload enviado por el frontend con los montos del período.
 */
function construirCorreoRecibo(empleado, recibo) {
  const nombre = `${empleado.nombres} ${empleado.apellidos}`.trim();
  const periodo = String(recibo.periodo ?? "Período de nómina");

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
    ["T.S.S. (3% del pago mensual)", recibo.tss],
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
  correoConfigurado,
  enviarCorreo,
  construirCorreoRecibo,
};
