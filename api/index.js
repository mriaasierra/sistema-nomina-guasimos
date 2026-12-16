"use strict";

/**
 * Punto de entrada serverless para Vercel.
 *
 * IMPORTANTE — modo de despliegue: este proyecto se despliega como
 * funciones serverless (framework "Other"), NO como "backend Node".
 * El `vercel.json` raíz declara `"framework": null` para forzar el
 * modo Other y evitar que la autodetección de Vercel use el builder
 * de backends (que busca `app`/`index`/`server` en la raíz o `src/`,
 * ignora `api/index.js` y falla con "No entrypoint found").
 * Si crea el proyecto a mano en el dashboard, ponga también allí
 * Framework Preset = "Other" y Root Directory = raíz del repo.
 *
 * Vercel ejecuta este archivo como función (`api/index.js`) y le delega
 * TODAS las peticiones HTTP mediante los rewrites de `vercel.json`
 * (`/api/(.*)`, `/api`, `/health` y `/health/db`). El Express de
 * `backend/src/app.js` recibe la URL original y responde igual que en
 * local, porque NO llama a `app.listen` (eso solo ocurre en
 * `backend/src/server.js`, usado por `npm run dev` / `npm start`).
 *
 * CommonJS deliberado: el backend es CommonJS y Vercel lo soporta tal
 * cual con `require` / `module.exports`.
 *
 * Variables de entorno (se configuran en el dashboard de Vercel):
 *   DATABASE_URL / DB_*      → PostgreSQL / Supabase
 *   CORS_ORIGIN              → origen del frontend desplegado
 *   JWT_SECRET, JWT_EXPIRES_IN
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM
 */
const app = require("../backend/src/app");

module.exports = app;
