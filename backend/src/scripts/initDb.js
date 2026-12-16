"use strict";

const fs = require("fs");
const path = require("path");
const { pool, closePool } = require("../config/database");

const schemaPath = path.resolve(__dirname, "../../database/schema.sql");

/**
 * Catálogo inicial de tipos de nómina, que en la UI se muestra como
 * "Tipo de vinculación" (Empleado, Obrero y Comisión de servicio).
 * La siembra es idempotente: respeta registros existentes.
 */
const TIPOS_NOMINA_INICIALES = [
  {
    codigo: "EMPLEADO",
    nombre: "Empleado",
    descripcion: "Personal empleado de nómina regular",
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
 * Regla definitiva de vinculación (acordada con el Ing. Julio César
 * Pérez González): "Fijo" y "Contratado" se unifican en un único tipo
 * "Empleado". Idempotente y protegida:
 *
 *  1. La fila FIJO se RENOMBRA a EMPLEADO conservando su id: los
 *     empleados fijos heredan el cambio solos (su FK no se toca).
 *  2. Los empleados CONTRATADO pasan a apuntar a EMPLEADO.
 *  3. El texto histórico `tipo_vinculacion` ("Fijo"/"Contratado")
 *     se normaliza a "Empleado".
 *  4. La fila CONTRATADO se retira del catálogo SOLO si ya ningún
 *     empleado la referencia (guard NOT EXISTS; la FK es RESTRICT).
 *
 * "Obrero" y "Comisión de servicio" no se tocan: sus empleados, su
 * estado en el directorio y la exclusión de nómina quedan intactos.
 */
async function migrarVinculacionEmpleado() {
  // 1) Renombra FIJO → EMPLEADO sin cambiar el id de la fila.
  const renombrado = await pool.query(
    `UPDATE public.tipos_nomina
     SET codigo = 'EMPLEADO', nombre = 'Empleado',
         descripcion = 'Personal empleado de nómina regular'
     WHERE codigo = 'FIJO'
       AND NOT EXISTS (
         SELECT 1 FROM public.tipos_nomina WHERE codigo = 'EMPLEADO'
       )`,
  );

  // 2) Empleados CONTRATADO y FIJO (si el renombre no aplicó porque
  //    EMPLEADO ya existía) pasan a apuntar a EMPLEADO.
  const movidos = await pool.query(
    `UPDATE public.empleados e
     SET tipo_nomina_id = t.id
     FROM public.tipos_nomina t
     WHERE t.codigo = 'EMPLEADO'
       AND e.tipo_nomina_id IN (
         SELECT id FROM public.tipos_nomina
         WHERE codigo IN ('CONTRATADO', 'FIJO')
       )`,
  );

  // 3) Normaliza el texto histórico de vinculación.
  const textos = await pool.query(
    `UPDATE public.empleados
     SET tipo_vinculacion = 'Empleado'
     WHERE tipo_vinculacion IN ('Fijo', 'Contratado')`,
  );

  // 4) Retira CONTRATADO y FIJO del catálogo solo si ya ningún empleado
  //    los referencia (guard NOT EXISTS; la FK es ON DELETE RESTRICT).
  const retirado = await pool.query(
    `DELETE FROM public.tipos_nomina
     WHERE codigo IN ('CONTRATADO', 'FIJO')
       AND NOT EXISTS (
         SELECT 1 FROM public.empleados
         WHERE tipo_nomina_id = tipos_nomina.id
       )`,
  );

  if (
    renombrado.rowCount ||
    movidos.rowCount ||
    textos.rowCount ||
    retirado.rowCount
  ) {
    console.log(
      `[db:init] Vinculación unificada: tipo renombrado (${renombrado.rowCount}), ` +
        `empleados movidos (${movidos.rowCount}), textos normalizados ` +
        `(${textos.rowCount}), catálogo retirado (${retirado.rowCount}).`,
    );
  }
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
  await migrarVinculacionEmpleado();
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
