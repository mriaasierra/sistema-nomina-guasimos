"use strict";

const createCrudController = require("./crudController");
const asyncHandler = require("../middlewares/asyncHandler");
const { HttpError } = require("../utils/httpError");
const { ok } = require("../utils/response");
const Empleado = require("../models/empleado.model");
const TipoNomina = require("../models/tipoNomina.model");
const PagoHistorial = require("../models/pagoHistorial.model");
const Vacacion = require("../models/vacacion.model");
const Liquidacion = require("../models/liquidacion.model");

const base = createCrudController(Empleado, {
  // La cédula es opcional desde el registro del frontend.
  requiredOnCreate: [
    "nombres",
    "apellidos",
    "fecha_ingreso",
  ],
});

function esVacio(valor) {
  return (
    valor === undefined ||
    valor === null ||
    (typeof valor === "string" && valor.trim() === "")
  );
}

/**
 * `tipo_nomina_id` es la relación principal del empleado.
 * Cuando el cliente no envía `tipo_vinculacion`, se deriva automáticamente
 * del nombre del tipo de nómina seleccionado (p. ej. "Fijo", "Contratado",
 * "Obrero", "Comisión de servicio"). Un valor explícito siempre se respeta.
 */
async function completarTipoVinculacion(body) {
  if (!esVacio(body.tipo_vinculacion) || esVacio(body.tipo_nomina_id)) {
    return body;
  }

  const tipo = await TipoNomina.findById(body.tipo_nomina_id);
  if (tipo && !esVacio(tipo.nombre)) {
    body.tipo_vinculacion = String(tipo.nombre).trim();
  }
  return body;
}

const create = asyncHandler(async (req, res) => {
  const body = await completarTipoVinculacion(req.body || {});

  if (esVacio(body.tipo_vinculacion)) {
    throw new HttpError(
      400,
      "Debe indicar el tipo de vinculación (tipo_nomina_id o tipo_vinculacion)",
      [
        {
          field: "tipo_vinculacion",
          message:
            "es obligatorio; se deriva del tipo de nómina si no se envía",
        },
      ],
    );
  }

  req.body = body;
  return base.create(req, res);
});

const update = asyncHandler(async (req, res) => {
  const body = req.body || {};

  // Si la petición incluye un tipo de nómina, se deriva la vinculación desde
  // el catálogo (cuando no viene informada) para mantener ambos sincronizados.
  if (!esVacio(body.tipo_nomina_id)) {
    await completarTipoVinculacion(body);
  }

  return base.update(req, res);
});

module.exports = {
  ...base,
  create,
  update,

  getByCedula: asyncHandler(async (req, res) => {
    const empleado = await Empleado.findByCedula(req.params.cedula);
    if (!empleado) {
      throw new HttpError(404, "Empleado no encontrado");
    }
    return ok(res, empleado);
  }),

  listByTipoNomina: asyncHandler(async (req, res) => {
    const { rows, total, limit, offset } = await Empleado.findByTipoNomina(
      req.params.tipoNominaId,
      req.query,
    );
    return ok(res, rows, { total, limit, offset });
  }),

  listPagos: asyncHandler(async (req, res) => {
    const { rows, total, limit, offset } = await PagoHistorial.findByEmpleado(
      req.params.id,
      req.query,
    );
    return ok(res, rows, { total, limit, offset });
  }),

  listVacaciones: asyncHandler(async (req, res) => {
    const { rows, total, limit, offset } = await Vacacion.findByEmpleado(
      req.params.id,
      req.query,
    );
    return ok(res, rows, { total, limit, offset });
  }),

  listLiquidaciones: asyncHandler(async (req, res) => {
    const { rows, total, limit, offset } = await Liquidacion.findByEmpleado(
      req.params.id,
      req.query,
    );
    return ok(res, rows, { total, limit, offset });
  }),
};
