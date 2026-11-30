-- ============================================================
-- Importación de datos → Supabase
-- Sistema de Nómina · Alcaldía Bolivariana del Municipio Guásimos
-- ============================================================
--
-- Origen : respaldo_guasimos.sql (pg_dump SIN lista de columnas).
--          El dump usa el orden físico de la BD local, donde las
--          columnas agregadas después (lugar_nacimiento, estado_civil,
--          tipo_cuenta, tipo_sangre) quedaron AL FINAL de `empleados`,
--          mientras que database/schema.sql las ubica en otra posición.
--          Por eso el INSERT posicional fallaba en Supabase con
--          "invalid input syntax for type integer" (el JSON de
--          hijos_detalle caía en la columna integer hijos_menores).
--
-- Este archivo declara explícitamente los nombres de columna REALES
-- de database/schema.sql en cada INSERT, así que el orden físico de
-- la tabla de destino es irrelevante.
--
-- Uso:
--   1. Cree el esquema en Supabase ejecutando `backend/database/schema.sql`
--      (SQL Editor o psql).
--   2. Ejecute este archivo completo (SQL Editor o psql).
--
-- Es idempotente: ALTER ... IF NOT EXISTS y ON CONFLICT DO NOTHING
-- permiten re-ejecutarlo sin romper por duplicados.
-- Orden seguro para las llaves foráneas:
--   usuarios → cargos → oficinas → tipos_nomina → empleados
-- ============================================================

SET client_encoding = 'UTF8';

BEGIN;

-- Columna de autenticación local (hash bcrypt). El login del backend
-- la requiere y algunos esquemas creados antes no la incluyen.
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS password_hash text;

-- ------------------------------------------------------------
-- 1) Usuarios (conserva password_hash; nunca se expone por la API)
-- ------------------------------------------------------------
INSERT INTO public.usuarios
    (id, auth_id, nombre, usuario, email, rol, activo, created_at, ultimo_login, created_by, password_hash)
VALUES
    ('b71c742a-f98d-45de-a5dc-946ca7d55873', NULL, 'Ysmary Guerrero', 'ysmary', 'balgueare@gmail.com', 'nomina', true, '2026-11-23 19:31:02.860583+00', NULL, NULL, '$2b$12$eVEOwVd7ciDIJEs2.ugl4eCIRoQrcFuzZdSLXXylxGGGp8NDq5J/i'),
    ('fddd10ac-f95d-4a30-a88e-2f83780f8a3a', NULL, 'Julio Perez', 'rrhh_jefe', 'julioguasimos@gmail.com', 'admin', true, '2026-11-23 19:29:53.091149+00', NULL, NULL, '$2b$12$Iqb39WBrBRrY2JYGFDUsZelpsy7p/hHPAuwlxSurNimH.xp36niZe'),
    ('ae846a0d-019d-4e53-98e5-50db5f41e2f0', NULL, 'Maria Sierra', 'mariasierra', 'admin@gmail.com', 'admin', true, '2026-11-23 19:29:53.091149+00', '2026-11-25 14:53:23.1338+00', NULL, '$2b$12$WrGOZx9Jz5h2L3W70Ki7eOcnoY61NqIuUwL/t8Ex/UfFiPXuaqVT6')
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- 2) Cargos
-- ------------------------------------------------------------
INSERT INTO public.cargos
    (id, nombre, activo, created_at)
VALUES
    ('dfc6187c-c3d7-449d-a9e3-d087610bcd67', 'Director', true, '2026-11-23 19:22:44.385302+00'),
    ('076d3ba5-58da-4060-87fb-8b156c6a25d1', 'Obrero', true, '2026-11-23 19:22:44.385302+00'),
    ('64c6148c-872a-4458-8997-7539b7fe1c0e', 'Alto funcionario', true, '2026-11-23 19:22:44.385302+00'),
    ('1902d35a-0490-4eb0-bdb6-d17c33ccfa8f', 'Coordinador', true, '2026-11-23 19:22:44.385302+00'),
    ('80bd2a08-0e44-4070-b3a6-7b7aea7eb587', 'Asistente Administrativo', true, '2026-11-23 19:22:44.385302+00')
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- 3) Oficinas / Dependencias
-- ------------------------------------------------------------
INSERT INTO public.oficinas
    (id, nombre, activa, codigo, descripcion, created_at)
VALUES
    ('a34a7fac-a298-4716-a09e-12021c3c953b', 'Casa de los Abuelos', true, '1', 'Atención y bienestar al adulto mayor', '2026-11-23 00:20:03.929946+00'),
    ('ce0e8bc6-c738-42ee-bf2d-2abd7632e212', 'Registro del Municipio Guásimos', true, '2', 'Registro civil y trámites locales', '2026-11-23 00:20:03.929946+00'),
    ('15cb0ab3-700e-410f-99a8-d0c3e70fc0ce', 'Dirección de Administración', true, '3', 'Gestión financiera y administrativa', '2026-11-23 00:20:03.929946+00'),
    ('d55379f3-8a71-4a88-bd35-ded56728e451', 'Sindicatura', true, '4', 'Asesoría y representación legal', '2026-11-23 00:20:03.929946+00'),
    ('13d9e5f1-ef60-412b-b942-416c962e006c', 'Dirección de Servicios Comunitarios', true, '5', 'Servicios públicos y mantenimiento', '2026-11-23 00:20:03.929946+00'),
    ('821fd41c-aa53-48e2-9e3c-860e402d0773', 'Dirección de Rentas', true, '6', 'Recaudación y tributos municipales', '2026-11-23 00:20:03.929946+00'),
    ('57c11ada-40d2-47ac-a1a1-cdf868dbc40d', 'Sala Técnica de Autogobierno', true, '7', 'Apoyo técnico y comunal', '2026-11-23 00:20:03.929946+00'),
    ('9f3fdde1-4a99-4584-b9fe-f600c5956cf3', 'Dirección de Desarrollo Urbano', true, '8', 'Planificación y obras urbanas', '2026-11-23 00:20:03.929946+00'),
    ('d822c1ab-6d99-497a-a145-b10897f59f46', 'Dirección de Gestión Social, Misiones y Grandes Misiones', true, '9', 'Programas y atención social', '2026-11-23 00:20:03.929946+00'),
    ('c0de8656-1b1a-4f1e-9a0d-020443e195e3', 'Secretaría de Deporte', true, '10', 'Promoción y actividades deportivas', '2026-11-23 00:20:03.929946+00'),
    ('390b386b-2153-4f6e-87d0-fefba6fbaf58', 'Secretaría de la Vivienda', true, '11', 'Gestión habitacional municipal', '2026-11-23 00:20:03.929946+00'),
    ('83a7a283-38a4-4a65-8ad0-3911475e0bdb', 'Ambulatorio de Caneyes', true, '12', 'Atención primaria en salud', '2026-11-23 00:20:03.929946+00'),
    ('8325aaa1-4831-425b-b60e-19ad8dff055f', 'Sist. de Protección Integral de Niños, Niñas y Adolescentes', true, '13', 'Protección infantil y familiar', '2026-11-23 00:20:03.929946+00'),
    ('5f454bbf-67e4-48e6-b39c-4af59c6ac52c', 'Despacho', true, '14', 'Despacho del alcalde o alcaldesa', '2026-11-23 00:20:03.929946+00'),
    ('df6c298b-8c27-47f3-9019-3b7647b62824', 'Secretaría de Turismo', true, '15', 'Promoción turística del municipio', '2026-11-23 00:20:03.929946+00'),
    ('a089abb3-8619-4ab5-906f-3a9744d754f6', 'Secretaría de Seguridad Ciudadana', true, '16', 'Coordinación de seguridad ciudadana', '2026-11-23 00:20:03.929946+00'),
    ('d6246a1a-4540-47aa-bf3a-5d47a6f92452', 'Protección Civil', true, '17', 'Prevención y atención de emergencias', '2026-11-23 00:20:03.929946+00'),
    ('1f480037-a7ad-4e9a-95e0-af58b60e3614', 'Dirección General', true, '18', 'Coordinación ejecutiva general', '2026-11-23 00:20:03.929946+00'),
    ('e8fcce97-e1fc-4610-aff2-da12cf00eca7', 'Sala Universitaria', true, '19', 'Apoyo académico y estudiantil', '2026-11-23 00:20:03.929946+00'),
    ('b2577ef1-6ab9-4847-9100-1e1d96266f33', 'Secretaría de Cultura', true, '20', 'Promoción cultural y eventos', '2026-11-23 00:20:03.929946+00'),
    ('27568108-d314-43e0-b835-b088dce6cb32', 'Dirección de Recursos Humanos', true, '21', 'Gestión del talento humano y nómina', '2026-11-23 00:20:03.929946+00'),
    ('1f08d2bf-70fd-4ad3-9b77-b2c17771547c', 'Sin dirección', true, '22', 'Asignación pendiente o sin oficina', '2026-11-23 00:20:03.929946+00'),
    ('b6cad9b9-eec3-4fd7-81a0-db29a82a36c0', 'Auditoría', true, '23', 'Control interno y auditoría', '2026-11-23 00:20:03.929946+00')
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- 4) Tipos de nómina (vinculación: Fijo / Contratado / Obrero / Comisión)
--    Nota: se corrigió la descripción de FIJO, que venía con encoding
--    roto en el dump original ("Alcald�a" → "Alcaldía").
-- ------------------------------------------------------------
INSERT INTO public.tipos_nomina
    (id, codigo, nombre, frecuencia, activa, descripcion, created_at)
VALUES
    ('027d5438-eff5-4779-bfb6-694e4ff10002', 'FIJO', 'Fijo', 'quincenal', true, 'Personal fijo de la Alcaldía', '2026-11-24 19:59:25.526361+00'),
    ('921a98ee-068e-487a-8530-fc8e23e96acc', 'CONTRATADO', 'Contratado', 'quincenal', true, 'Personal contratado', '2026-11-24 19:59:25.541452+00'),
    ('70b8e9fe-a4e0-4ae5-821e-d8ee27766b48', 'OBRERO', 'Obrero', 'quincenal', true, 'Personal obrero', '2026-11-24 19:59:25.549736+00'),
    ('c438dd1f-41c4-4956-bd05-b260be626dcf', 'COMISION_SERVICIO', 'Comisión de servicio', 'quincenal', true, 'Personal en comisión de servicio', '2026-11-25 12:47:29.98265+00')
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------
-- 5) Empleados
--    Mapeo del orden físico local → columnas reales del esquema:
--    pos 16 'formacion_academica', pos 18 JSON 'hijos_detalle',
--    y las últimas 4 posiciones del dump corresponden a
--    lugar_nacimiento, estado_civil, tipo_cuenta y tipo_sangre
--    (columnas agregadas con ALTER al final de la tabla local).
-- ------------------------------------------------------------
INSERT INTO public.empleados
    (id, cedula, nombres, apellidos, estatus, fecha_ingreso, sueldo_base,
     foto_url, created_at, fecha_nacimiento, direccion, telefono, correo,
     banco, numero_cuenta, formacion_academica, hijos_menores, hijos_detalle,
     emergencia_nombre, emergencia_telefono, emergencia_parentesco,
     tiene_enfermedad, enfermedad_detalle,
     talla_pantalon, talla_camisa, talla_zapatos, enfermedad_notas, genero,
     antiguedad_otras_instituciones, municipio, parroquia, sector,
     punto_referencia, zona, estado, tipo_vinculacion,
     aplica_nomina_regular, nivel_tabulador, tiene_hijos,
     oficina_id, cargo_id, tipo_nomina_id,
     lugar_nacimiento, estado_civil, tipo_cuenta, tipo_sangre)
VALUES
    ('378da35e-5900-4469-be0c-afb6ce8474b9', '33.254.853', 'Luis Emiro', 'Moreno Rozo',
     'Activo', '2025-08-04', 348.00, NULL,
     '2026-11-25 14:57:43.094154+00', '2006-10-09',
     'Pueblo chiquito, calle alto prado', '04247516819', 'guasimosnosune@gmail.com',
     'Banco de Venezuela', '020112345676543589076543',
     'No registra', 0,
     '[{"cedula": "30651079", "nombre": "Luis Moreno", "parentesco": "Otro", "fecha_nacimiento": "2004-08-06"}]',
     NULL, NULL, NULL, false, NULL,
     '36', 'L', '41', NULL, 'Masculino',
     0, NULL, NULL, NULL, NULL, NULL, NULL, 'Fijo',
     true, NULL, false,
     '1f480037-a7ad-4e9a-95e0-af58b60e3614',
     '1902d35a-0490-4eb0-bdb6-d17c33ccfa8f',
     '027d5438-eff5-4779-bfb6-694e4ff10002',
     NULL, NULL, NULL, NULL),
    ('0d89adce-1168-4691-827c-d7d61eda616e', '22.677.185', 'Giovanny André', 'Rey Peña',
     'Activo', '2026-01-21', 130.00, NULL,
     '2026-11-25 17:17:08.660652+00', '1992-09-15',
     'Caneyes, calle principal, sector la pedregosa, casa 2-70', '04262792240', 'giovanny.rey92@gmail.com',
     'Banco de Venezuela', '01020129260000304324',
     'Bachiller', 0,
     '[{"cedula": "10.173.454", "nombre": "Carmen Peña", "parentesco": "Madre", "fecha_nacimiento": "1970-07-16"}]',
     NULL, NULL, NULL, false, NULL,
     '32', 'M', '40', NULL, 'Masculino',
     0, NULL, NULL, NULL, NULL, NULL, NULL, 'Contratado',
     true, NULL, false,
     '1f480037-a7ad-4e9a-95e0-af58b60e3614',
     '80bd2a08-0e44-4070-b3a6-7b7aea7eb587',
     '921a98ee-068e-487a-8530-fc8e23e96acc',
     'San Cristóbal', 'Soltero(a)', 'Corriente', NULL)
ON CONFLICT DO NOTHING;

COMMIT;

-- ------------------------------------------------------------
-- Verificación sugerida (ejecutar después):
--   SELECT count(*) FROM public.usuarios;     -- 3
--   SELECT count(*) FROM public.cargos;       -- 5
--   SELECT count(*) FROM public.oficinas;     -- 23
--   SELECT count(*) FROM public.tipos_nomina; -- 4
--   SELECT count(*) FROM public.empleados;    -- 2
--   SELECT nombres, formacion_academica, hijos_detalle,
--          lugar_nacimiento, estado_civil, tipo_cuenta, tipo_sangre
--   FROM public.empleados;                    -- columnas nuevas en su sitio
-- ------------------------------------------------------------
