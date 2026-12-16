"use strict";

const fs = require("fs");
const path = require("path");
const { pool, closePool } = require("../config/database");

const schemaPath = path.resolve(__dirname, "../../database/schema.sql");

/**
 * Catálogo inicial de tipos de nómina, que en la UI se muestra como
 * "Tipo de vinculación" (Fijo, Contratado, Obrero y Comisión de servicio).
 * La siembra es idempotente: respeta registros existentes.
 */
const TIPOS_NOMINA_INICIALES = [
  {
    codigo: "FIJO",
    nombre: "Fijo",
    descripcion: "Personal fijo de nómina regular",
  },
  {
    codigo: "CONTRATADO",
    nombre: "Contratado",
    descripcion: "Personal bajo contrato de servicios",
  },
  {
    codigo: "OBRERO",
    nombre: "Obrero",
    descripcion: "Personal obrero",
  },
  {
    codigo: "COMISION_SERVICIO",
    nombre: "Comisión de servicio",
    descripcion: "Personal en comisión de servicio",
  },
];

async function seedTiposNomina() {
  for (const tipo of TIPOS_NOMINA_INICIALES) {
    await pool.query(
      `INSERT INTO public.tipos_nomina (codigo, nombre, frecuencia, activa, descripcion)
       VALUES ($1, $2, 'quincenal', true, $3)
       ON CONFLICT DO NOTHING`,
      [tipo.codigo, tipo.nombre, tipo.descripcion],
    );
    // Normaliza el nombre visible si el registro ya existía con otro texto.
    await pool.query(
      `UPDATE public.tipos_nomina SET nombre = $2 WHERE codigo = $1 AND nombre <> $2`,
      [tipo.codigo, tipo.nombre],
    );
  }
  console.log(
    `[db:init] Catálogo de tipos de nómina verificado (${TIPOS_NOMINA_INICIALES.length} registros).`,
  );
}

/**
 * Migración de catálogo: el cargo "Empleado fijo" pasa a llamarse
 * "Asistente Administrativo", nombre exacto de la escala oficial del
 * frontend (`lib/cargos.ts`) para que la sugerencia de sueldo y las
 * deducciones fijas (S.S.O. 6,42 · P.I.E. 0,40 sobre 348) se apliquen.
 * Idempotente y protegida contra colisión del UNIQUE de `nombre`:
 * los empleados referencian `cargo_id`, así que heredan el cambio solos.
 */
async function migrarCargoEmpleadoFijo() {
  const { rowCount } = await pool.query(
    `UPDATE public.cargos
     SET nombre = 'Asistente Administrativo'
     WHERE nombre = 'Empleado fijo'
       AND NOT EXISTS (
         SELECT 1 FROM public.cargos WHERE nombre = 'Asistente Administrativo'
       )`,
  );
  if (rowCount > 0) {
    console.log(
      `[db:init] Cargo "Empleado fijo" renombrado a "Asistente Administrativo" (${rowCount} registro(s)).`,
    );
  }
}

/**
 * Cargos que alimentan el selector del wizard (el catálogo `cargos` de la
 * BD). Síndico ya tiene escala en lib/cargos.ts; los demás tienen escala
 * pendiente (ver `pendiente` en lib/cargos.ts). Idempotente: si el nombre
 * ya existe, no se toca.
 */
const CARGOS_INICIALES = [
  "Síndico",
  "Registrador Civil",
  "Registrador Civil del Municipio",
  "Abogado adjunto Sindicatura",
  "Auditor",
  "Defensor Municipal",
  "Comisario",
  "Fiscal",
  "Concejero",
  "Encargado de sala de autogobierno",
  "Secretario",
  "Bionalista",
];

/**
 * Migración de catálogo: "Secretaria" pasa a "Secretario". Debe correr antes
 * del seed para que el nombre nuevo no se cree duplicado. Idempotente y
 * protegida contra colisión del UNIQUE de `nombre`; los empleados referencian
 * `cargo_id`, así que conservan su cargo.
 */
async function migrarCargoSecretaria() {
  const { rowCount } = await pool.query(
    `UPDATE public.cargos
     SET nombre = 'Secretario'
     WHERE nombre = 'Secretaria'
       AND NOT EXISTS (
         SELECT 1 FROM public.cargos WHERE nombre = 'Secretario'
       )`,
  );
  if (rowCount > 0) {
    console.log(
      `[db:init] Cargo "Secretaria" renombrado a "Secretario" (${rowCount} registro(s)).`,
    );
  }
}

async function seedCargos() {
  for (const nombre of CARGOS_INICIALES) {
    await pool.query(
      `INSERT INTO public.cargos (nombre, activo) VALUES ($1, true)
       ON CONFLICT (nombre) DO NOTHING`,
      [nombre],
    );
  }
  console.log(
    `[db:init] Catálogo de cargos verificado (${CARGOS_INICIALES.length} cargos de referencia).`,
  );
}

async function main() {
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`No se encontró el esquema en ${schemaPath}`);
  }

  const sql = fs.readFileSync(schemaPath, "utf8");

  console.log("[db:init] Aplicando esquema relacional...");
  await pool.query(sql);
  console.log("[db:init] Esquema aplicado correctamente.");

  await seedTiposNomina();
  await migrarCargoSecretaria();
  await seedCargos();
  await migrarCargoEmpleadoFijo();
}


main()
  .catch((error) => {
    console.error("[db:init] Error al inicializar la base de datos:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
