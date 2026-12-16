"use strict";

const { Router } = require("express");
const controller = require("../controllers/pagoHistorial.controller");
const { validateBody, validateIdParam } = require("../middlewares/validate");
const schemas = require("../middlewares/validationSchemas");

const router = Router();
const schema = schemas.pagosHistorial;
const schemaRecibo = schemas.envioRecibo;
const schemaLote = schemas.envioRecibosLote;

router.get(
  "/empleado/:empleadoId",
  validateIdParam("empleadoId", "uuid"),
  controller.listByEmpleado,
);

router.get(
  "/periodo/:periodoId",
  validateIdParam("periodoId", "uuid"),
  controller.listByPeriodo,
);

router.get("/", controller.list);

router.post(
  "/",
  validateBody(schema.fields, schema.requiredOnCreate),
  controller.excluirComision,
  controller.create,
);

// Envío individual del recibo de pago al correo del empleado.
// Debe declararse antes de las rutas `/:id` para no ser capturado por ellas.
router.post(
  "/enviar-recibo",
  validateBody(schemaRecibo.fields, schemaRecibo.requiredOnCreate),
  controller.enviarRecibo,
);

// Envío por lote: todos los recibos de un periodo, con errores
// por destinatario y sin tumbar el lote.
router.post(
  "/enviar-recibos",
  validateBody(schemaLote.fields, schemaLote.requiredOnCreate),
  controller.enviarRecibosLote,
);

router.get("/:id", validateIdParam("id", "uuid"), controller.getById);

router.put(
  "/:id",
  validateIdParam("id", "uuid"),
  validateBody(schema.fields),
  controller.update,
);

router.patch(
  "/:id",
  validateIdParam("id", "uuid"),
  validateBody(schema.fields),
  controller.update,
);

router.delete("/:id", validateIdParam("id", "uuid"), controller.remove);

module.exports = router;
