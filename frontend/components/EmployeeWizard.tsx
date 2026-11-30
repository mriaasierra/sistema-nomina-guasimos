"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Contact,
  HeartPulse,
  Pencil,
  Plus,
  Save,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import ModalPortal from "@/components/ModalPortal";
import {
  cargoOficial,
  gradosAcademicos,
  PORCENTAJES_PROFESIONALIZACION,
  type GradoAcademico,
} from "@/lib/cargos";
import {
  formatoMoneda,
  type Empleado,
  type Familiar,
} from "@/lib/empleados";
import type { Catalogos } from "@/lib/api/catalogos";

interface EmployeeWizardProps {
  open: boolean;
  onClose: () => void;
  onSave: (empleado: Empleado) => void;
  /** Empleado a editar; si es null el formulario crea uno nuevo. */
  empleado?: Empleado | null;
  /** Catálogos reales (`cargos`, `oficinas`, `tipos-nomina`) con sus UUIDs. */
  catalogos: Catalogos;
  /** Deshabilita el botón de guardar mientras viaja la petición. */
  guardando?: boolean;
  /** Mensaje de error devuelto por el backend, si lo hay. */
  error?: string;
}

interface FormState {
  cedula: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  genero: string;
  lugarNacimiento: string;
  estadoCivil: string;
  direccion: string;
  telefono: string;
  correo: string;
  // Datos laborales (UUIDs de los catálogos reales)
  cargoId: string;
  gradoAcademico: string;
  oficinaId: string;
  /** Único selector de vinculación: UUID del catálogo `tipos_nomina`. */
  tipoNominaId: string;
  estatus: string;
  fechaIngreso: string;
  sueldoBase: string;
  banco: string;
  numeroCuenta: string;
  /** Ahorro / Corriente (estándar bancario venezolano). */
  tipoCuenta: string;
  // Tallas y salud
  camisa: string;
  pantalon: string;
  calzado: string;
  /** Grupo sanguíneo (O+, O-, A+, A-, B+, B-, AB+, AB-). */
  tipoSangre: string;
  tieneEnfermedad: string;
  enfermedadDetalle: string;
  enfermedadNotas: string;
}

const formularioVacio: FormState = {
  cedula: "",
  nombres: "",
  apellidos: "",
  fechaNacimiento: "",
  genero: "Masculino",
  lugarNacimiento: "",
  estadoCivil: "",
  direccion: "",
  telefono: "",
  correo: "",
  cargoId: "",
  gradoAcademico: "No registra",
  oficinaId: "",
  tipoNominaId: "",
  estatus: "Activo",
  fechaIngreso: "",
  sueldoBase: "",
  banco: "Banco de Venezuela",
  numeroCuenta: "",
  tipoCuenta: "",
  camisa: "",
  pantalon: "",
  calzado: "",
  tipoSangre: "",
  tieneEnfermedad: "No",
  enfermedadDetalle: "",
  enfermedadNotas: "",
};

const familiarVacio: Familiar = {
  nombre: "",
  parentesco: "Hijo(a)",
  cedula: "",
  fechaNacimiento: "",
};

/** Convierte DD/MM/AAAA a AAAA-MM-DD para los campos date del formulario. */
function aInputFecha(fecha: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fecha;
  const coincidencia = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(fecha);
  return coincidencia
    ? `${coincidencia[3]}-${coincidencia[2].padStart(2, "0")}-${coincidencia[1].padStart(2, "0")}`
    : "";
}

/** Normaliza la fecha guardada al formato institucional DD/MM/AAAA. */
function aFechaGuardada(fecha: string, porDefecto: string): string {
  if (!fecha) return porDefecto;
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  return coincidencia
    ? `${coincidencia[3]}/${coincidencia[2]}/${coincidencia[1]}`
    : fecha;
}

/** Verifica que el grado académico seleccionado sea uno de los reconocidos. */
function esGradoAcademico(valor: string): valor is GradoAcademico {
  return gradosAcademicos.some((grado) => grado === valor);
}

function formDesdeEmpleado(empleado: Empleado): FormState {
  return {
    cedula: empleado.cedula,
    nombres: empleado.nombres,
    apellidos: empleado.apellidos,
    fechaNacimiento: aInputFecha(empleado.fechaNacimiento),
    genero: empleado.genero || "Masculino",
    lugarNacimiento: empleado.lugarNacimiento ?? "",
    estadoCivil: empleado.estadoCivil ?? "",
    direccion: empleado.direccion,
    telefono: empleado.telefono,
    correo: empleado.correo,
    cargoId: empleado.cargoId ?? "",
    gradoAcademico: empleado.gradoAcademico || "No registra",
    oficinaId: empleado.oficinaId ?? "",
    tipoNominaId: empleado.tipoNominaId ?? "",
    estatus: empleado.estado === "Retirado" ? "Retirado" : "Activo",
    fechaIngreso: aInputFecha(empleado.fechaIngreso),
    sueldoBase: String(empleado.sueldoBase ?? ""),
    banco: empleado.banco || "Banco de Venezuela",
    numeroCuenta: empleado.numeroCuenta ?? "",
    tipoCuenta: empleado.tipoCuenta ?? "",
    camisa: empleado.tallas.camisa === "—" ? "" : empleado.tallas.camisa,
    pantalon: empleado.tallas.pantalon === "—" ? "" : empleado.tallas.pantalon,
    calzado: empleado.tallas.calzado === "—" ? "" : empleado.tallas.calzado,
    tipoSangre: empleado.salud.tipoSangre ?? "",
    tieneEnfermedad: empleado.salud.tieneEnfermedad ? "Sí" : "No",
    enfermedadDetalle: empleado.salud.detalle ?? "",
    enfermedadNotas: empleado.salud.notas ?? "",
  };
}

const pasos = [
  {
    label: "Datos Personales",
    short: "Personales",
    desc: "Identificación y contacto",
    icon: UserRound,
  },
  {
    label: "Datos Laborales y Bancarios",
    short: "Laborales",
    desc: "Cargo, vinculación y cuenta bancaria",
    icon: Briefcase,
  },
  {
    label: "Carga Familiar/Hijos",
    short: "Familiar",
    desc: "Familiares a cargo",
    icon: UsersRound,
  },
  {
    label: "Tallas/Salud",
    short: "Tallas/Salud",
    desc: "Tallas e información médica",
    icon: HeartPulse,
  },
];

const inputCls =
  "w-full rounded-lg border border-line/70 bg-surface/70 px-3 py-2.5 text-base text-ink outline-none transition placeholder:text-subtle focus:border-gold/60 focus:ring-2 focus:ring-gold/10 [color-scheme:light] dark:[color-scheme:dark]";
/** Variante del input para campos con error de validación del paso. */
const inputErrorCls =
  "w-full rounded-lg border border-rose-500/70 bg-surface/70 px-3 py-2.5 text-base text-ink outline-none transition placeholder:text-subtle focus:border-rose-500/70 focus:ring-2 focus:ring-rose-500/10 [color-scheme:light] dark:[color-scheme:dark]";
const labelCls = "mb-1.5 block text-sm font-medium text-muted";
const errorCls = "mt-1 block text-xs font-medium text-rose-500 dark:text-rose-300";

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  wide = false,
  readOnly = false,
  error,
}: {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  type?: string;
  wide?: boolean;
  readOnly?: boolean;
  /** Mensaje de validación del paso; marca el campo en rojo. */
  error?: string;
}) {
  return (
    <label className={wide ? "sm:col-span-2" : ""}>
      <span className={labelCls}>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        aria-readonly={readOnly}
        aria-invalid={Boolean(error)}
        className={`${error ? inputErrorCls : inputCls} ${readOnly ? "cursor-not-allowed opacity-80" : ""}`}
      />
      {error && <span className={errorCls}>{error}</span>}
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  wide = false,
  placeholder,
  error,
}: {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  options: readonly { value: string; label: string }[];
  wide?: boolean;
  placeholder?: string;
  /** Mensaje de validación del paso; marca el campo en rojo. */
  error?: string;
}) {
  return (
    <label className={wide ? "sm:col-span-2" : ""}>
      <span className={labelCls}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        className={error ? inputErrorCls : inputCls}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opcion) => (
          <option key={opcion.value} value={opcion.value}>
            {opcion.label}
          </option>
        ))}
      </select>
      {error && <span className={errorCls}>{error}</span>}
    </label>
  );
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-5 border-b border-line/70 pb-3">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
    </div>
  );
}

export default function EmployeeWizard({
  open,
  onClose,
  onSave,
  empleado = null,
  catalogos,
  guardando = false,
  error: errorBackend = "",
}: EmployeeWizardProps) {
  const [paso, setPaso] = useState(0);
  const [form, setForm] = useState<FormState>(formularioVacio);
  const [familiares, setFamiliares] = useState<Familiar[]>([{ ...familiarVacio }]);
  const [error, setError] = useState("");
  /** Errores de validación del paso actual, indexados por campo. */
  const [erroresCampos, setErroresCampos] = useState<Record<string, string>>({});
  const editando = Boolean(empleado);

  useEffect(() => {
    if (!open) return;
    setForm(empleado ? formDesdeEmpleado(empleado) : formularioVacio);
    setFamiliares(
      empleado && empleado.cargaFamiliar.length > 0
        ? empleado.cargaFamiliar.map((familiar) => ({
            ...familiar,
            fechaNacimiento: aInputFecha(familiar.fechaNacimiento),
          }))
        : [{ ...familiarVacio }],
    );
    setPaso(0);
    setError("");
    setErroresCampos({});
  }, [open, empleado]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  const set = (campo: keyof FormState) => (valor: string) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
    setError("");
    // Al corregir el campo, se retira su marca de error.
    setErroresCampos((prev) => {
      if (!(campo in prev)) return prev;
      const copia = { ...prev };
      delete copia[campo];
      return copia;
    });
  };

  /**
   * Al elegir un cargo se sugiere el sueldo base de la escala oficial;
   * el valor queda editable porque el backend persiste `sueldo_base`.
   */
  const seleccionarCargo = (cargoId: string) => {
    const nombre = catalogos.nombreCargo(cargoId);
    const config = nombre === "—" ? undefined : cargoOficial(nombre);
    setForm((prev) => ({
      ...prev,
      cargoId,
      sueldoBase:
        config && (prev.sueldoBase === "" || prev.cargoId !== cargoId)
          ? String(config.sueldoBase)
          : prev.sueldoBase,
    }));
    setError("");
    setErroresCampos((prev) => {
      if (!("cargoId" in prev) && !("sueldoBase" in prev)) return prev;
      const copia = { ...prev };
      delete copia.cargoId;
      if (config) delete copia.sueldoBase;
      return copia;
    });
  };

  const actualizarFamiliar = (
    index: number,
    campo: keyof Familiar,
    valor: string,
  ) => {
    setFamiliares((prev) =>
      prev.map((f, i) => (i === index ? { ...f, [campo]: valor } : f)),
    );
    if (campo === "nombre") {
      setErroresCampos((prev) => {
        const clave = `familiar-${index}-nombre`;
        if (!(clave in prev)) return prev;
        const copia = { ...prev };
        delete copia[clave];
        return copia;
      });
    }
  };

  /**
   * Valida los campos obligatorios de un paso y devuelve los errores
   * indexados por campo (vacío = paso válido).
   *
   * Reglas por paso:
   * - Personales: nombres, apellidos, lugar de nacimiento y estado civil.
   *   La cédula es opcional (solo se valida su formato si se escribe),
   *   al igual que la fecha de nacimiento, dirección, teléfono y correo.
   * - Laborales: cargo, oficina y tipo de vinculación (si el catálogo
   *   tiene opciones), fecha de ingreso y sueldo base > 0. El banco tiene
   *   valor por defecto y el número de cuenta es opcional.
   * - Familiar: sin obligatorios, pero una fila con cédula o fecha y sin
   *   nombre se considera incompleta.
   * - Tallas/Salud: tallas opcionales; si declara una condición médica
   *   debe describirla.
   */
  const validarPaso = (indice: number): Record<string, string> => {
    const errores: Record<string, string> = {};

    if (indice === 0) {
      // La cédula es opcional: solo se valida el formato si se escribe.
      const cedula = form.cedula.trim();
      if (cedula && (!/^[0-9.\s]+$/.test(cedula) || !cedula.replace(/[.\s]/g, ""))) {
        errores.cedula = "La cédula solo admite dígitos (p. ej. 25.618.094).";
      }
      if (!form.nombres.trim()) errores.nombres = "Los nombres son obligatorios.";
      if (!form.apellidos.trim()) errores.apellidos = "Los apellidos son obligatorios.";
      if (!form.lugarNacimiento.trim()) {
        errores.lugarNacimiento = "El lugar de nacimiento es obligatorio.";
      }
      if (!form.estadoCivil) errores.estadoCivil = "Seleccione el estado civil.";
    }

    if (indice === 1) {
      if (opcionesCargo.length > 0 && !form.cargoId) {
        errores.cargoId = "Seleccione el cargo.";
      }
      if (opcionesOficina.length > 0 && !form.oficinaId) {
        errores.oficinaId = "Seleccione la oficina / dependencia.";
      }
      if (opcionesTipoNomina.length > 0 && !form.tipoNominaId) {
        errores.tipoNominaId = "Seleccione el tipo de vinculación.";
      }
      if (!form.fechaIngreso) {
        errores.fechaIngreso = "Indique la fecha de ingreso.";
      }
      if (!form.sueldoBase.trim()) {
        errores.sueldoBase = "Indique el sueldo base (Bs.).";
      } else {
        const sueldo = Number(form.sueldoBase);
        if (!Number.isFinite(sueldo) || sueldo <= 0) {
          errores.sueldoBase = "El sueldo base debe ser un número mayor a 0.";
        }
      }
    }

    if (indice === 2) {
      familiares.forEach((f, i) => {
        const filaIncompleta =
          !f.nombre.trim() && Boolean(f.cedula.trim() || f.fechaNacimiento);
        if (filaIncompleta) {
          errores[`familiar-${i}-nombre`] =
            "Indique el nombre del familiar o deje la fila vacía.";
        }
      });
    }

    if (indice === 3) {
      if (form.tieneEnfermedad === "Sí" && !form.enfermedadDetalle.trim()) {
        errores.enfermedadDetalle =
          "Describa la condición médica declarada o márquela como 'No'.";
      }
    }

    return errores;
  };

  /** Mensaje del banner con el detalle de lo que falta en el paso. */
  const resumenErrores = (indice: number, errores: Record<string, string>): string => {
    const detalle = Object.entries(errores).map(([clave, mensaje]) =>
      clave.startsWith("familiar-")
        ? `Familiar ${Number(clave.split("-")[1]) + 1}: ${mensaje}`
        : mensaje,
    );
    return `Revise el paso «${pasos[indice].label}» antes de continuar: ${detalle.join(" ")}`;
  };

  /**
   * Cambia de paso validando el actual (y los intermedios si se salta
   * hacia adelante con las pestañas). Volver atrás siempre está permitido.
   */
  const irAPaso = (destino: number) => {
    if (destino === paso) return;

    if (destino < paso) {
      setPaso(destino);
      setError("");
      setErroresCampos({});
      return;
    }

    for (let i = paso; i < destino; i++) {
      const errores = validarPaso(i);
      if (Object.keys(errores).length > 0) {
        setPaso(i);
        setErroresCampos(errores);
        setError(resumenErrores(i, errores));
        return;
      }
    }

    setError("");
    setErroresCampos({});
    setPaso(destino);
  };

  const siguiente = () => irAPaso(paso + 1);

  const guardar = () => {
    // El guardado valida todos los pasos en orden y se detiene en el
    // primero con pendientes, mostrando sus errores marcados.
    for (let i = 0; i < pasos.length; i++) {
      const errores = validarPaso(i);
      if (Object.keys(errores).length > 0) {
        setPaso(i);
        setErroresCampos(errores);
        setError(resumenErrores(i, errores));
        return;
      }
    }
    setError("");
    setErroresCampos({});

    const gradoSeleccionado: GradoAcademico = esGradoAcademico(form.gradoAcademico)
      ? form.gradoAcademico
      : "No registra";

    const cargaFamiliar = familiares
      .filter((f) => f.nombre.trim() !== "")
      .map((f) => ({
        ...f,
        nombre: f.nombre.trim(),
        fechaNacimiento: aFechaGuardada(f.fechaNacimiento, "No registrada"),
      }));

    const resultado: Empleado = {
      id: empleado?.id ?? "",
      cedula: form.cedula.trim(),
      nombres: form.nombres.trim(),
      apellidos: form.apellidos.trim(),
      cargo: catalogos.nombreCargo(form.cargoId),
      departamento: catalogos.nombreOficina(form.oficinaId),
      tipoNomina: catalogos.nombreTipoNomina(form.tipoNominaId),
      /** Derivado del catálogo: la vinculación mostrada es el tipo de nómina real. */
      tipoVinculacion: catalogos.nombreTipoNomina(form.tipoNominaId),
      gradoAcademico: gradoSeleccionado,
      fechaIngreso: aFechaGuardada(form.fechaIngreso, ""),
      sueldoBase: Number(form.sueldoBase) || 0,
      estado: form.estatus === "Retirado" ? "Retirado" : "Activo",
      fechaNacimiento: aFechaGuardada(form.fechaNacimiento, ""),
      genero: form.genero,
      lugarNacimiento: form.lugarNacimiento.trim(),
      estadoCivil: form.estadoCivil,
      direccion: form.direccion,
      telefono: form.telefono,
      correo: form.correo,
      banco: form.banco,
      numeroCuenta: form.numeroCuenta,
      tipoCuenta: form.tipoCuenta,
      cargaFamiliar,
      tallas: {
        camisa: form.camisa || "—",
        pantalon: form.pantalon || "—",
        calzado: form.calzado || "—",
      },
      salud: {
        tipoSangre: form.tipoSangre,
        enfermedades: form.enfermedadDetalle || "Ninguna",
        observaciones: form.enfermedadNotas || "Sin observaciones",
        tieneEnfermedad: form.tieneEnfermedad === "Sí",
        detalle: form.enfermedadDetalle,
        notas: form.enfermedadNotas,
      },
      // UUIDs reales de los catálogos, tal como los espera el backend.
      cargoId: form.cargoId,
      oficinaId: form.oficinaId,
      tipoNominaId: form.tipoNominaId,
    };

    onSave(resultado);
  };

  const nombreCargo = catalogos.nombreCargo(form.cargoId);
  const configCargo = nombreCargo === "—" ? undefined : cargoOficial(nombreCargo);
  const porcentajeProfesionalizacion = esGradoAcademico(form.gradoAcademico)
    ? PORCENTAJES_PROFESIONALIZACION[form.gradoAcademico]
    : 0;

  const opcionesCargo = catalogos.cargos.map((cargo) => ({
    value: cargo.id,
    label: cargo.nombre,
  }));
  const opcionesOficina = catalogos.oficinas.map((oficina) => ({
    value: oficina.id,
    label: oficina.nombre,
  }));
  const opcionesTipoNomina = catalogos.tiposNomina.map((tipo) => ({
    value: tipo.id,
    label: tipo.nombre,
  }));

  let contenido: ReactNode = null;

  if (paso === 0) {
    contenido = (
      <>
        <SectionTitle
          title="Datos Personales"
          subtitle="Información de identificación, nacimiento y medios de contacto."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Cédula de identidad"
            value={form.cedula}
            onChange={set("cedula")}
            placeholder="Ej. 25.618.094"
            error={erroresCampos.cedula}
          />
          <Field label="Correo electrónico institucional" value={form.correo} onChange={set("correo")} placeholder="nombre@guasimos.gob.ve" type="email" />
          <Field
            label="Nombres"
            value={form.nombres}
            onChange={set("nombres")}
            placeholder="Ej. José Antonio"
            error={erroresCampos.nombres}
          />
          <Field
            label="Apellidos"
            value={form.apellidos}
            onChange={set("apellidos")}
            placeholder="Ej. Ferrer Rodríguez"
            error={erroresCampos.apellidos}
          />
          <Field label="Fecha de nacimiento" value={form.fechaNacimiento} onChange={set("fechaNacimiento")} type="date" />
          <Field
            label="Lugar de nacimiento"
            value={form.lugarNacimiento}
            onChange={set("lugarNacimiento")}
            placeholder="Ej. Guásimos, Táchira"
            error={erroresCampos.lugarNacimiento}
          />
          <SelectField
            label="Género"
            value={form.genero}
            onChange={set("genero")}
            options={[
              { value: "Masculino", label: "Masculino" },
              { value: "Femenino", label: "Femenino" },
            ]}
          />
          <SelectField
            label="Estado civil"
            value={form.estadoCivil}
            onChange={set("estadoCivil")}
            placeholder="Seleccione el estado civil"
            error={erroresCampos.estadoCivil}
            options={[
              { value: "Soltero(a)", label: "Soltero(a)" },
              { value: "Casado(a)", label: "Casado(a)" },
              { value: "Divorciado(a)", label: "Divorciado(a)" },
              { value: "Viudo(a)", label: "Viudo(a)" },
              { value: "Concubino(a)", label: "Concubino(a)" },
            ]}
          />
          <Field label="Dirección de habitación" value={form.direccion} onChange={set("direccion")} placeholder="Calle, número, sector" wide />
          <Field label="Teléfono" value={form.telefono} onChange={set("telefono")} placeholder="0414-000-0000" />
        </div>
      </>
    );
  } else if (paso === 1) {
    contenido = (
      <>
        <SectionTitle
          title="Datos Laborales y Bancarios"
          subtitle="Relación laboral, tipo de vinculación y datos para el pago de la nómina."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField
            label="Cargo"
            value={form.cargoId}
            onChange={seleccionarCargo}
            options={opcionesCargo}
            placeholder="Seleccione un cargo"
            error={erroresCampos.cargoId}
          />
          <SelectField
            label="Grado académico"
            value={form.gradoAcademico}
            onChange={set("gradoAcademico")}
            options={gradosAcademicos.map((grado) => ({ value: grado, label: grado }))}
          />
          <SelectField
            label="Oficina / Dependencia"
            value={form.oficinaId}
            onChange={set("oficinaId")}
            options={opcionesOficina}
            placeholder="Seleccione una oficina"
            error={erroresCampos.oficinaId}
          />
          <SelectField
            label="Tipo de vinculación"
            value={form.tipoNominaId}
            onChange={set("tipoNominaId")}
            options={opcionesTipoNomina}
            placeholder="Seleccione el tipo de vinculación"
            error={erroresCampos.tipoNominaId}
          />
          <SelectField
            label="Estatus"
            value={form.estatus}
            onChange={set("estatus")}
            options={[
              { value: "Activo", label: "Activo" },
              { value: "Retirado", label: "Retirado" },
            ]}
          />
          <Field
            label="Fecha de ingreso"
            value={form.fechaIngreso}
            onChange={set("fechaIngreso")}
            type="date"
            error={erroresCampos.fechaIngreso}
          />
          <Field
            label="Sueldo base (Bs.)"
            value={form.sueldoBase}
            onChange={set("sueldoBase")}
            type="number"
            placeholder="Ej. 348"
            error={erroresCampos.sueldoBase}
          />
          <p className="mt-1 text-xs leading-relaxed text-muted sm:col-span-2">
            {configCargo
              ? `Escala oficial para ${nombreCargo}: ${formatoMoneda(configCargo.sueldoBase)} · S.S.O. ${formatoMoneda(configCargo.sso)} · P.I.E. ${formatoMoneda(configCargo.pje)} · Profesionalización ${Math.round(porcentajeProfesionalizacion * 100)}%.`
              : "El sueldo base se sugiere desde la escala oficial al elegir el cargo y queda editable."}
          </p>
          <SelectField
            label="Banco"
            value={form.banco}
            onChange={set("banco")}
            options={[
              { value: "Banco de Venezuela", label: "Banco de Venezuela" },
              { value: "Banesco", label: "Banesco" },
              { value: "Banco Provincial", label: "Banco Provincial" },
              { value: "BOD", label: "BOD" },
              { value: "Banco Bis", label: "Banco Bis" },
            ]}
          />
          <SelectField
            label="Tipo de cuenta"
            value={form.tipoCuenta}
            onChange={set("tipoCuenta")}
            placeholder="Seleccione el tipo de cuenta"
            options={[
              { value: "Ahorro", label: "Ahorro" },
              { value: "Corriente", label: "Corriente" },
            ]}
          />
          <Field label="Número de cuenta" value={form.numeroCuenta} onChange={set("numeroCuenta")} placeholder="0000-0000-00-0000000000" />
        </div>
      </>
    );
  } else if (paso === 2) {
    contenido = (
      <>
        <SectionTitle
          title="Carga Familiar/Hijos"
          subtitle="Registre los familiares a cargo para efectos de beneficios y deducciones."
        />
        <div className="space-y-3">
          {familiares.map((f, index) => (
            <div
              key={index}
              className="rounded-xl border border-line/60 bg-surface/50 p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-gold/80">
                  <Contact className="h-3.5 w-3.5" /> Familiar {index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => setFamiliares((prev) => prev.filter((_, i) => i !== index))}
                  className="rounded-md p-1.5 text-muted transition hover:bg-rose-500/10 hover:text-rose-300"
                  aria-label={`Eliminar familiar ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  label="Nombre completo"
                  value={f.nombre}
                  onChange={(v) => actualizarFamiliar(index, "nombre", v)}
                  placeholder="Nombre y apellidos"
                  error={erroresCampos[`familiar-${index}-nombre`]}
                />
                <SelectField
                  label="Parentesco"
                  value={f.parentesco}
                  onChange={(v) => actualizarFamiliar(index, "parentesco", v)}
                  options={[
                    { value: "Hijo(a)", label: "Hijo(a)" },
                    { value: "Cónyuge", label: "Cónyuge" },
                    { value: "Madre", label: "Madre" },
                    { value: "Padre", label: "Padre" },
                    { value: "Hermano(a)", label: "Hermano(a)" },
                    { value: "Otro", label: "Otro" },
                  ]}
                />
                <Field
                  label="Cédula"
                  value={f.cedula}
                  onChange={(v) => actualizarFamiliar(index, "cedula", v)}
                  placeholder="Ej. 32.114.908"
                />
                <Field
                  label="Fecha de nacimiento"
                  value={f.fechaNacimiento}
                  onChange={(v) => actualizarFamiliar(index, "fechaNacimiento", v)}
                  type="date"
                />
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setFamiliares((prev) => [...prev, { ...familiarVacio }])}
            className="inline-flex items-center gap-2 rounded-lg border border-dashed border-gold/40 bg-gold/[0.04] px-4 py-2.5 text-sm font-medium text-gold transition hover:bg-gold/10"
          >
            <Plus className="h-4 w-4" /> Agregar familiar
          </button>
        </div>
      </>
    );
  } else {
    contenido = (
      <>
        <SectionTitle
          title="Tallas/Salud"
          subtitle="Tallas de dotación, grupo sanguíneo y condición de salud relevante para el puesto."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField
            label="Tipo de sangre"
            value={form.tipoSangre}
            onChange={set("tipoSangre")}
            placeholder="Seleccione el tipo de sangre"
            options={["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map(
              (tipo) => ({ value: tipo, label: tipo }),
            )}
          />
          <SelectField
            label="Talla de camisa"
            value={form.camisa}
            onChange={set("camisa")}
            options={["XS", "S", "M", "L", "XL", "XXL"].map((talla) => ({
              value: talla,
              label: talla,
            }))}
          />
          <Field label="Talla de pantalón" value={form.pantalon} onChange={set("pantalon")} placeholder="Ej. 32" />
          <Field label="Talla de zapato (calzado)" value={form.calzado} onChange={set("calzado")} placeholder="Ej. 41" />
          <SelectField
            label="¿Presenta alguna condición médica?"
            value={form.tieneEnfermedad}
            onChange={set("tieneEnfermedad")}
            options={[
              { value: "No", label: "No" },
              { value: "Sí", label: "Sí" },
            ]}
          />
          <Field
            label="Condición médica / alergias"
            value={form.enfermedadDetalle}
            onChange={set("enfermedadDetalle")}
            placeholder="Ej. Hipertensión controlada"
            wide
            error={erroresCampos.enfermedadDetalle}
          />
          <label className="sm:col-span-2">
            <span className={labelCls}>Notas médicas</span>
            <textarea
              value={form.enfermedadNotas}
              onChange={(e) => set("enfermedadNotas")(e.target.value)}
              rows={3}
              placeholder="Información adicional relevante"
              className={inputCls}
            />
          </label>
        </div>
      </>
    );
  }

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizard-title"
        className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-black/60"
      >
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-gold">
              {editando ? <Pencil className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}
            </span>
            <div>
              <h2 id="wizard-title" className="text-base font-semibold text-ink">
                {editando ? "Editar Empleado" : "Nuevo Empleado"}
              </h2>
              <p className="mt-0.5 text-sm text-muted">
                {editando
                  ? `Modificación de ficha · ${empleado?.id} · Alcaldía Bolivariana del Municipio Guásimos`
                  : "Registro de personal · Alcaldía Bolivariana del Municipio Guásimos"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar formulario"
            className="rounded-lg p-2 text-muted transition hover:bg-card hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Pestañas */}
        <div className="flex gap-1 overflow-x-auto border-b border-line bg-surface/30 px-3 py-3 sm:px-5">
          {pasos.map((p, index) => {
            const Icon = p.icon;
            const activo = index === paso;
            const completo = index < paso;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => irAPaso(index)}
                className={`flex min-w-[130px] flex-1 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                  activo
                    ? "border-gold/40 bg-gold/10"
                    : completo
                      ? "border-emerald-300 bg-emerald-100 dark:border-emerald-500/20 dark:bg-emerald-500/[0.05]"
                      : "border-transparent hover:bg-card/50"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold ${
                    activo
                      ? "border-gold/40 bg-gold text-navy-950"
                      : completo
                        ? "border-emerald-300 bg-emerald-100 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-line text-muted"
                  }`}
                >
                  {completo ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                </span>
                <span className="min-w-0">
                  <span
                    className={`block truncate text-sm font-semibold ${
                      activo ? "text-gold-light" : "text-muted"
                    }`}
                  >
                    {p.short}
                  </span>
                  <span className="mt-0.5 hidden truncate text-sm text-muted sm:block">
                    {p.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {(error || errorBackend) && (
            <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error || errorBackend}
            </div>
          )}
          {contenido}
        </div>

        {/* Pie */}
        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface/40 px-5 py-4 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-muted transition hover:border-slate-500 hover:text-ink"
          >
            Cancelar
          </button>
          <div className="flex items-center gap-2">
            {paso > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPaso((p) => p - 1);
                  setError("");
                  setErroresCampos({});
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-muted transition hover:border-slate-500 hover:text-ink"
              >
                <ChevronLeft className="h-4 w-4" /> Atrás
              </button>
            )}
            {paso < pasos.length - 1 ? (
              <button
                type="button"
                onClick={siguiente}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gold px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-gold transition hover:bg-gold-light"
              >
                Siguiente <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={guardar}
                disabled={guardando}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gold px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-gold transition hover:bg-gold-light disabled:cursor-wait disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {guardando ? "Guardando…" : editando ? "Guardar cambios" : "Guardar empleado"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
