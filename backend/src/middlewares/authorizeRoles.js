"use strict";

const { HttpError } = require("../utils/httpError");

/**
 * Guard de roles para routers completos. Se monta en `routes/index.js`
 * ANTES del router del módulo, así protege todos sus endpoints (GET/POST/
 * PUT/PATCH/DELETE), incluidos los que se agreguen después.
 *
 * Roles actuales (tabla `usuarios.rol`):
 *  - "admin":  superadministrador (mariasierra, rrhh_jefe). Acceso total.
 *  - "nomina": personal de nómina (ysmary). Solo Dashboard, Empleados y
 *              Nómina; el resto de módulos queda bloqueado en API y UI.
 */
function authorizeRoles(...rolesPermitidas) {
  return function authorizeRolesMiddleware(req, res, next) {
    const rol = req.auth && req.auth.rol;

    if (!rol) {
      return next(
        new HttpError(401, "La sesión no incluye un rol válido. Inicie sesión nuevamente."),
      );
    }

    if (!rolesPermitidas.includes(rol)) {
      return next(
        new HttpError(
          403,
          `Su rol (${rol}) no tiene acceso a este módulo. Contacte al administrador.`,
        ),
      );
    }

    return next();
  };
}

module.exports = { authorizeRoles };
