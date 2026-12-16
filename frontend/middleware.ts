import { NextResponse, type NextRequest } from "next/server";

/**
 * Marca de sesión legible por el middleware.
 *
 * Debe mantenerse sincronizada con `CLAVE_COOKIE_SESION` de
 * `lib/config.ts` (valor "guasimos_sesion").
 *
 * IMPORTANTE: este archivo NO importa nada más. El middleware se
 * empaqueta por separado para el runtime Edge de Vercel; los imports
 * relativos a módulos locales (p. ej. "./lib/config") rompen la
 * resolución del bundle en producción ("Failed to load the ES module:
 * /var/task/frontend/middleware.js"). El bundle queda autocontenido.
 */
const CLAVE_COOKIE_SESION = "guasimos_sesion";

/**
 * Protección de navegación del panel.
 *
 * La cookie `guasimos_sesion` es solo una marca: no contiene el token.
 * Si no existe, el usuario nunca inició sesión (o cerró sesión), así que
 * se le redirige a `/login` antes de renderizar el panel.
 *
 * La validación real del token ocurre en `SessionProvider` mediante
 * `GET /api/auth/me`. Si el token expiró o el usuario fue desactivado,
 * el provider limpia la sesión y vuelve a `/login`.
 */
export function middleware(request: NextRequest) {
  const tieneMarca =
    request.cookies.get(CLAVE_COOKIE_SESION)?.value === "1";

  if (tieneMarca) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // Solo las rutas del panel. `/login`, `/api` y los assets quedan fuera.
  matcher: [
    "/",
    "/personal/:path*",
    "/nomina/:path*",
    "/vacaciones/:path*",
    "/liquidaciones/:path*",
  ],
};
