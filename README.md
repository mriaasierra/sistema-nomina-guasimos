# Sistema de Nómina y Liquidaciones · Alcaldía Bolivariana del Municipio Guásimos

Sistema web para administrar el personal, la nómina quincenal, las vacaciones y bonos vacacionales, y las liquidaciones / prestaciones sociales / utilidades de la Alcaldía Bolivariana del Municipio Guásimos.

---

## 1. Descripción general

### Módulos principales

| Módulo | Qué hace |
|---|---|
| **Autenticación y sesión** | Login con JWT (8 h), redirección de rutas protegidas, usuario real en la barra superior y logout. |
| **Dashboard** | Resumen ejecutivo con datos reales (empleados, periodos, vacaciones, bonos, liquidaciones) y tarjeta de la **tasa BCV** consultada en vivo. |
| **Personal** | Directorio de empleados con filtros (oficina y tipo de vinculación en el servidor; edad e hijos en el cliente), alta/edición con asistente de 3 pasos, ficha completa e imprimible en carta vertical, y baja lógica (`estatus = Retirado`). |
| **Nómina y Pagos** | Planilla institucional quincenal (18 columnas), proceso que persiste el periodo y los pagos por empleado, planilla imprimible y **recibo individual por correo**. |
| **Vacaciones** | Dos pestañas: Control de Disfrute y Bono Vacacional (15 días × sueldo diario), con cambio de estatus en línea. |
| **Liquidaciones** | Calculadora de finiquito (prestaciones, vacaciones/bono/utilidades fraccionadas, anticipos) más tres historiales: finiquitos, abonos trimestrales de prestaciones y pagos de utilidades. |

### Stack tecnológico

| Capa | Tecnología |
|---|---|
| **Frontend** | Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 3 · lucide-react |
| **Backend** | Node.js 18+ · Express 4 · JWT (`jsonwebtoken`) + `bcryptjs` · `helmet` · `cors` · `morgan` · `nodemailer` (SMTP) · desplegable en Vercel serverless (`api/index.js`) |
| **Base de datos** | PostgreSQL 17 con extensión `pgcrypto` (UUID) — 15 tablas |
| **Cliente HTTP** | `frontend/lib/api.ts`: inyecta `Authorization: Bearer`, desenvuelve `{ ok, data, meta }` y ante `401` limpia la sesión y redirige a `/login` |

---

## 2. Arquitectura y estructura del proyecto

```text
sistema-nomina-guasimos/
├── README.md
├── package.json                    # Raíz del despliegue: dependencias para la función de Vercel
├── vercel.json                     # Rewrites: /api/(.*), /api, /health y /health/db → /api/index.js
├── api/index.js                    # ★ Entrada serverless de Vercel: exporta el app Express del backend
│
├── frontend/                          # Aplicación Next.js (puerto 3000)
│   ├── middleware.ts                  # Protege las rutas del panel vía cookie marcadora de sesión
│   ├── app/
│   │   ├── login/page.tsx             # Formato de inicio de sesión
│   │   ├── api/tasa-bcv/route.ts      # Endpoint interno: consulta ve.dolarapi.com (cache 1 h)
│   │   └── (panel)/                   # Rutas protegidas del panel
│   │       ├── layout.tsx             # SessionProvider valida /auth/me antes de renderizar
│   │       ├── page.tsx               # Dashboard (agregador real + TasaBcvCard)
│   │       ├── personal/page.tsx      # Directorio + CRUD de empleados
│   │       ├── nomina/page.tsx        # Planilla quincenal, proceso e historial
│   │       ├── vacaciones/page.tsx    # Disfrute y Bono Vacacional
│   │       └── liquidaciones/page.tsx # Finiquitos, prestaciones y utilidades
│   ├── components/
│   │   ├── SessionProvider.tsx        # Valida la sesión con GET /api/auth/me
│   │   ├── Topbar.tsx · Sidebar.tsx · AppShell.tsx
│   │   ├── EmployeeWizard.tsx         # Asistente de registro/edición (4 pasos, validación por paso)
│   │   ├── EmployeeDetail.tsx         # Ficha del empleado (4 secciones)
│   │   ├── PlanillaNominaTable.tsx    # Tabla oficial de la planilla (18 columnas) + totales
│   │   ├── PayrollProcessModal.tsx    # Vista previa y confirmación del proceso de nómina
│   │   ├── PayslipModal.tsx           # Recibo individual imprimible + envío por correo
│   │   └── TasaBcvCard.tsx            # Indicador BCV (nunca inventa valores)
│   └── lib/
│       ├── api.ts                     # Cliente HTTP central (Bearer, envelope, manejo de 401)
│       ├── auth.ts · config.ts       # Sesión persistente y constantes (API_URL, cookie)
│       ├── cargos.ts                  # Escala oficial de cargos/sueldos y grados académicos
│       ├── nomina.ts                  # ★ Motor de cálculo de la planilla quincenal
│       ├── empleados.ts · vacaciones.ts · liquidaciones.ts   # Modelos, cálculos y mocks de respaldo
│       └── api/                       # ★ Adaptadores por módulo (mapper snake_case ↔ camelCase)
│           ├── empleados.ts · nomina.ts · vacaciones.ts
│           ├── liquidaciones.ts · catalogos.ts · dashboard.ts · comunes.ts
│
└── backend/                           # API REST Express (puerto 4000)
    ├── database/schema.sql            # ★ DDL idempotente de las 15 tablas + migraciones
    ├── esquema_actual.sql             # Referencia del esquema real (solo lectura)
    ├── .env.example                   # Plantilla de variables de entorno (DB, JWT, SMTP)
    └── src/
        ├── app.js · server.js         # Express y arranque ordenado
        ├── config/
        │   ├── env.js                 # Variables de entorno (incluye bloque smtp)
        │   ├── database.js            # Pool de PostgreSQL
        │   └── domain.js              # ★ Reglas de dominio: P.I.E., prima por hijo,
        │                              #   prorrateo quincenal, F.A.O.V. 1% (pago mensual) y T.S.S. 3% (sin prof.)
        ├── middlewares/
        │   ├── authenticateToken.js   # Verifica el JWT de cada petición
        │   ├── validate.js            # Valida body y parámetros (UUID/enteros)
        │   └── validationSchemas.js   # ★ Reglas por entidad y campos obligatorios
        ├── models/                    # Un modelo por tabla (15); baseModel.js implementa
        │                              #   CRUD con lista blanca de columnas y soporte jsonb
        ├── controllers/               # crudController genérico + auth + particularidades:
        │   ├── empleado.controller.js #   deriva tipo_vinculacion del tipo de nómina
        │   └── pagoHistorial.controller.js  # incluye enviarRecibo (correo)
        ├── routes/                    # index.js monta todo bajo /api con JWT; un router por entidad
        ├── services/mail.service.js   # ★ nodemailer (SMTP, timeouts explícitos) + plantilla del recibo (HTML y texto)
        ├── utils/                     # jwt.js · password.js (bcrypt) · response.js · httpError.js
        └── scripts/
            ├── initDb.js              # ★ Aplica schema.sql + seeds (tipos de nómina) + migraciones
            └── set-password.js        # Asigna contraseña a usuarios existentes (CLI)
```

---

## 3. Flujos principales y reglas clave

### Sesión

1. `POST /api/auth/login` devuelve un JWT (8 h) y el usuario público (nunca el hash).
2. El frontend guarda el token en `localStorage` y una **cookie marcadora** (`guasimos_sesion`) para que el middleware de Next redirija a `/login` las rutas del panel sin sesión.
3. `SessionProvider` valida con `GET /api/auth/me` antes de renderizar el panel; cualquier `401` limpia la sesión y devuelve al login.
4. Todo endpoint de `/api` exige `Authorization: Bearer <token>`, salvo `POST /api/auth/login`.

### Empleados (registro, edición y ficha)

- El **asistente** tiene 3 pasos (Personales → Laborales/Bancarios → Carga Familiar) con **validación por paso**: no deja avanzar (ni con "Siguiente" ni clicando pestañas) si faltan campos obligatorios, marcando en rojo los pendientes. Al elegir el cargo **no se autocompleta el sueldo base** (lo ingresa manualmente el usuario).
- La **cédula es opcional**: si se deja vacía no bloquea nada; el formato (solo dígitos) solo se valida si se escribe, y las vistas muestran "—" cuando no hay cédula.
- El **"Tipo de vinculación"** es un único selector conectado al catálogo `tipos_nomina` (Fijo, Contratado, Obrero, Comisión de servicio) vía `tipo_nomina_id`; el backend deriva `tipo_vinculacion` automáticamente desde ese catálogo.
- La ficha incluye lugar de nacimiento, estado civil, tipo de cuenta (Ahorro/Corriente) y tipo de sangre — todos persistidos en la base de datos.
- La **baja es lógica**: `PATCH /api/empleados/:id` con `estatus: "Retirado"`; el registro nunca se borra.

### Nómina quincenal (motor en `frontend/lib/nomina.ts`)

| Concepto | Regla |
|---|---|
| Quincena | `Sueldo Base / 2` |
| Prima de Profesionalización | Por grado académico: Bachiller/No registra 0% · T.S.U. 20% · Profesional 25% · Especialista 30% · Maestría 35% · Doctorado 40% — **prorrateada a la mitad en la quincena** |
| Prima de Antigüedad | 1% por año cumplido (máx. 30%) — prorrateada a la mitad (ej.: 348 × 1% = 3,48 → 1,74 quincenal) |
| Prima por Hijo | 6,25 Bs. por hijo registrado — se otorga **completa** en cada quincena (2 hijos → Bs. 12,50) |
| **Monto a Otorgar** | Quincena + Profesionalización/Antigüedad quincenales + Prima por Hijo completa (nunca el sueldo mensual completo) |
| **Pago Mensual** | Monto a Otorgar × 2 (espejo mensual de la quincena; base de F.A.O.V./T.S.S.) |
| Deducciones | S.S.O. y P.I.E. fijos por cargo (escala en `lib/cargos.ts`) · **F.A.O.V. 1% del Pago Mensual completo** · **T.S.S. 3% del Pago Mensual sin profesionalización** |
| **Monto a Pagar** | Monto a Otorgar − Total Deducciones |

- **Precisión decimal**: ningún concepto se redondea por separado; los valores exactos se mantienen en cadena y cada total se cierra a 2 decimales una sola vez (coincide con la planilla impresa).
- **Procesar** crea el periodo (`POST /api/nominas-periodos`) y un pago por empleado (`POST /api/pagos-historial`) con su `desglose_calculo` y snapshot del empleado.

### Recibo de pago por correo (nodemailer)

- `POST /api/pagos-historial/enviar-recibo` recibe el desglose cerrado del recibo y **busca al empleado en la base** para usar su **correo registrado**.
- `POST /api/pagos-historial/enviar-recibos` envía **por lote** todos los recibos de un periodo procesado (`{ "periodo_id": "<uuid>" }`), iterando de forma secuencial y controlada: un fallo por destinatario no tumba el lote y la respuesta detalla `{ enviados, fallidos, resultados }`.
- Respuestas claras: `400` si el empleado no tiene correo (o es inválido), `503` si el SMTP no está configurado, `502` si el envío falla y `504` si el servidor de correo no responde a tiempo — el transporte nodemailer lleva **timeouts explícitos** (`connectionTimeout`/`greetingTimeout` 10 s, `socketTimeout` 12 s), así que ninguna petición queda colgada.
- `services/mail.service.js` genera el correo institucional (HTML + texto plano) con datos del trabajador, asignaciones, deducciones y neto.
- En el recibo individual (`PayslipModal`), "Enviar por correo" muestra el correo registrado, el estado "Enviando…" y el resultado.

### Vacaciones y bono vacacional

- Pestaña **Disfrute**: registra periodos de vacaciones con días hábiles calculados.
- Pestaña **Bono**: 15 días × sueldo diario (sueldo base / 30).
- Ambas persisten en el backend (`/api/vacaciones` y `/api/bonos-vacacionales`) y permiten cambiar el estatus (Pendiente / En Disfrute / Pagado) directamente en la tabla.

### Liquidaciones, prestaciones y utilidades

- La **calculadora de finiquito** estima prestaciones sociales, vacaciones/bono vacacional/utilidades fraccionadas y descuenta anticipos; guarda la liquidación con su desglose.
- Los **días pendientes se guardan como enteros** (exigencia del esquema) mientras los montos conservan el cálculo exacto.
- Tres historiales en pantalla: finiquitos, abonos trimestrales de prestaciones y pagos de utilidades.

### Tasa BCV

- El dashboard consulta `/api/tasa-bcv` (endpoint interno de Next con cache de 1 h) que a su vez consulta `ve.dolarapi.com` con timeout de 12 s.
- Si no hay conexión, muestra "sin conexión" — **nunca** inventa un valor histórico.

---

## 4. Instalación, variables de entorno y puesta en marcha

### Requisitos

- Node.js ≥ 18.18
- PostgreSQL 17 (con permisos para crear la extensión `pgcrypto`)

### 1) Backend

```bash
cd backend
npm install
copy .env.example .env        # Windows (en Linux/macOS: cp .env.example .env)
```

Edite `backend/.env`:

| Variable | Descripción | Ejemplo / default |
|---|---|---|
| `PORT` | Puerto de la API | `4000` |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | Conexión PostgreSQL (o `DATABASE_URL` completa) | `localhost` / `5432` / `postgres` / `•••` / `nomina_guasimos` |
| `DB_SSL` / `DB_POOL_MAX` | SSL y tamaño del pool | `false` / `10` |
| `CORS_ORIGIN` | Origen permitido del frontend (varios, separados por coma) | `http://localhost:3000` |
| `JWT_SECRET` | Secreto de firma (mín. 32 caracteres, genérelo con `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) | — |
| `JWT_EXPIRES_IN` | Vigencia del token | `8h` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Servidor de correo para los recibos (`secure=true` solo en puerto 465; en Vercel use 465 o 587) | `smtp.gmail.com` / `587` / `false` |
| `SMTP_USER` / `SMTP_PASS` | Credenciales SMTP (en Gmail: contraseña de aplicación) | — |
| `SMTP_FROM` | Remitente institucional (si se omite, se usa `SMTP_USER`) | `"Alcaldía de Guásimos · Nómina <nomina@guasimos.gob.ve>"` |

> **Despliegue en Vercel (serverless):** la raíz del repo contiene `api/index.js` (exporta el app Express), `vercel.json` (con `"framework": null` para forzar el modo "Other" — si la autodetección clasifica el proyecto como backend Node, busca `app`/`index`/`server` en raíz o `src/`, ignora `api/` y falla con "No entrypoint found" — y rewrites de `/api/(.*)`, `/api`, `/health` y `/health/db` hacia la función) y un `package.json` raíz con las dependencias. En el dashboard use **Framework Preset = "Other"** y **Root Directory = raíz del repo**. Configure las variables de entorno en el dashboard (use `DATABASE_URL` de Supabase con `?sslmode=require` y `CORS_ORIGIN` con la URL del frontend desplegado). El ejecutor local no cambia: `backend/src/server.js` sigue siendo el runner de `npm run dev` / `npm start`, y nunca se ejecuta en serverless. Sin variables SMTP, el envío de recibos responde `503` sin romper el resto de la API.

Inicialice la base y arranque:

```bash
npm run db:init      # Aplica schema.sql + siembra tipos de nómina + migraciones idempotentes
npm run dev          # http://localhost:4000
```

Comprobaciones rápidas: `GET /health`, `GET /health/db` y `GET /api` (índice de módulos y reglas de dominio).

**Usuario de acceso**: si la tabla `usuarios` ya tiene usuarios, asigne la contraseña con el CLI:

```bash
npm run set-password -- usuario@guasimos.gob.ve "MiClaveSegura123"
```

(Contraseñas de 8 a 72 caracteres; se hashean con bcrypt de 12 rondas.)

### 2) Frontend

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000
```

Opcional: cree `frontend/.env.local` con `NEXT_PUBLIC_API_URL=http://localhost:4000` si el backend no está en esa dirección. Abra `http://localhost:3000`, inicie sesión y el panel carga con datos reales.

### Scripts útiles

| Carpeta | Script | Qué hace |
|---|---|---|
| `backend` | `npm run dev` / `npm start` | Servidor con recarga / producción |
| `backend` | `npm run db:init` | Esquema + seeds + migraciones (idempotente, re-ejecutable) |
| `backend` | `npm run set-password` | Asignar contraseña a un usuario |
| `frontend` | `npm run dev` / `npm run build` / `npm run start` | Desarrollo / build / producción |
| `frontend` | `npm run typecheck` | `tsc --noEmit` (verificación de tipos) |

---

## 5. Guía rápida de navegación en el código

"Quiero tocar…" → dónde mirar primero:

| Quiero… | Archivo(s) |
|---|---|
| Un **cálculo de nómina** (primas, deducciones, prorrateo) | `frontend/lib/nomina.ts` (motor) · `frontend/lib/cargos.ts` (escala de sueldos, S.S.O./P.I.E. y grados) · reglas documentadas en `backend/src/config/domain.js` |
| Un **cálculo de vacaciones/bono** | `frontend/lib/vacaciones.ts` |
| Un **cálculo de liquidación/finiquito** | `frontend/lib/liquidaciones.ts` |
| Un **formulario o su validación** | `frontend/components/EmployeeWizard.tsx` (asistente + `validarPaso`) · `frontend/components/VacacionFormModal.tsx` · `frontend/components/LiquidacionFiniquito.tsx` |
| La **ficha o tablas de empleados** | `frontend/components/EmployeeDetail.tsx` · `frontend/app/(panel)/personal/page.tsx` |
| Un **endpoint o su validación** | `backend/src/routes/{entidad}.routes.js` → `backend/src/middlewares/validationSchemas.js` → `backend/src/controllers/` |
| La **persistencia/SQL de una entidad** | `backend/src/models/{entidad}.model.js` (columnas, filtros, orden) sobre `baseModel.js` |
| El **envío de correos** | `backend/src/services/mail.service.js` (plantilla + SMTP) → `pagoHistorial.controller.js` (`enviarRecibo`) → `frontend/components/PayslipModal.tsx` (botón) → `frontend/lib/api/nomina.ts` (`enviarReciboPorCorreo`) |
| La **sesión/protección de rutas** | `frontend/lib/api.ts` · `frontend/lib/auth.ts` · `frontend/middleware.ts` · `frontend/components/SessionProvider.tsx` · `backend/src/middlewares/authenticateToken.js` |
| Un **adaptador frontend↔backend** (mappers, filtros) | `frontend/lib/api/{modulo}.ts` |
| El **esquema de la base o una migración** | `backend/database/schema.sql` + `backend/src/scripts/initDb.js` (seeds y migraciones idempotentes) |
| La **tasa BCV** | `frontend/app/api/tasa-bcv/route.ts` · `frontend/components/TasaBcvCard.tsx` · `frontend/lib/tasa-bcv.ts` |

---

*Proyecto interno de la Alcaldía Bolivariana del Municipio Guásimos · Dirección de Recursos Humanos.*
