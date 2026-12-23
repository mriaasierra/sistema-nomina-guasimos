"use client";

import { useEffect, useState } from "react";
import { jsPDF } from "jspdf";
import {
  AlertTriangle,
  Briefcase,
  Contact,
  FileDown,
  IdCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Printer,
  UserRoundMinus,
  UsersRound,
  X,
} from "lucide-react";
import ModalPortal from "@/components/ModalPortal";
import StatusBadge from "@/components/StatusBadge";
import { fijarPaginaImpresion } from "@/lib/print";
import {
  calcularEdad,
  edadesHijos,
  formatoAniosOtras,
  formatoMoneda,
  formatoTiempoServicio,
  hijosDelEmpleado,
  nombreCompleto,
  tiempoServicio,
  type Empleado,
} from "@/lib/empleados";

interface EmployeeDetailProps {
  empleado: Empleado | null;
  onClose: () => void;
  onEditar: (empleado: Empleado) => void;
  onDesactivar: (empleado: Empleado) => void;
}

function Detalle({
  label,
  valor,
  icono: Icono,
}: {
  label: string;
  valor: string;
  icono?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="rounded-xl border border-line/80 bg-surface/50 p-3.5">
      <p className="text-xs font-medium uppercase tracking-wider text-muted">
        {label}
      </p>
      <p className="mt-1.5 flex items-start gap-2 text-base font-medium text-ink">
        {Icono && <Icono className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold/70" />}
        <span className="break-words">{valor || "—"}</span>
      </p>
    </div>
  );
}

function textoEdad(fechaNacimiento: string): string {
  const edad = calcularEdad(fechaNacimiento);
  return edad === null ? "—" : `${edad} años`;
}

const secciones = [
  { label: "Personales", icon: Contact },
  { label: "Laborales y Bancarios", icon: Briefcase },
  { label: "Carga Familiar", icon: UsersRound },
];

export default function EmployeeDetail({
  empleado,
  onClose,
  onEditar,
  onDesactivar,
}: EmployeeDetailProps) {
  const [seccion, setSeccion] = useState(0);
  const [confirmandoBaja, setConfirmandoBaja] = useState(false);

  useEffect(() => {
    if (empleado) {
      setSeccion(0);
      setConfirmandoBaja(false);
    }
  }, [empleado]);

  useEffect(() => {
    if (!empleado) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmandoBaja) setConfirmandoBaja(false);
      else onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [empleado, onClose, confirmandoBaja]);

  // La ficha imprime en carta vertical (la orientación la fija el helper).
  useEffect(() => {
    if (!empleado) return;
    return fijarPaginaImpresion("portrait", "12mm");
  }, [empleado]);

  if (!empleado) return null;

  const iniciales = `${empleado.nombres[0] ?? ""}${empleado.apellidos[0] ?? ""}`.toUpperCase();
  const hijos = hijosDelEmpleado(empleado);
  const edadesHijo = edadesHijos(empleado);

  const yaDesactivado = empleado.estado === "Retirado";

  // ── Datos consolidados de TODAS las pestañas ──────────────────────
  // Se construyen al abrir la ficha (el objeto `empleado` ya llega
  // completo desde el servidor, sin carga diferida por pestaña), así la
  // hoja de impresión y el PDF siempre incluyen la información íntegra.
  const datosPersonales: Array<[string, string]> = [
    ["Cédula de identidad", empleado.cedula || "—"],
    ["Fecha de nacimiento", empleado.fechaNacimiento || "—"],
    ["Edad", textoEdad(empleado.fechaNacimiento)],
    ["Lugar de nacimiento", empleado.lugarNacimiento || "—"],
    ["Estado civil", empleado.estadoCivil || "—"],
    ["Género", empleado.genero || "—"],
    ["Teléfono", empleado.telefono || "—"],
    ["Correo electrónico", empleado.correo || "—"],
    ["Dirección de habitación", empleado.direccion || "—"],
  ];

  const datosLaborales: Array<[string, string]> = [
    ["Cargo", empleado.cargo || "—"],
    ["Grado académico", empleado.gradoAcademico || "—"],
    ["Oficina / Dependencia", empleado.departamento || "—"],
    ["Tipo de vinculación", empleado.tipoVinculacion || empleado.tipoNomina || "—"],
    ["Fecha de ingreso", empleado.fechaIngreso || "—"],
    ["Antigüedad en la Alcaldía", formatoTiempoServicio(tiempoServicio(empleado.fechaIngreso))],
    ["Años en otras instituciones", formatoAniosOtras(empleado.antiguedadOtras)],
    ["Sueldo base", formatoMoneda(empleado.sueldoBase)],
    ["Estatus", empleado.estado],
    ["Banco", empleado.banco || "—"],
    ["Tipo de cuenta", empleado.tipoCuenta || "—"],
    ["Número de cuenta", empleado.numeroCuenta || "—"],
  ];

  const fechaEmision = new Date().toLocaleDateString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  // ── Imprimir: hoja carta vertical vía window.print() ──────────────
  const imprimirFicha = () => {
    window.print();
  };

  // ── Descargar: PDF carta vertical generado en el navegador ────────
  const descargarFicha = () => {
    const doc = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "letter",
    });
    const ancho = doc.internal.pageSize.getWidth();
    const alto = doc.internal.pageSize.getHeight();
    const margen = 15;
    let y = 0;

    const nuevaPagina = () => {
      doc.addPage("letter", "portrait");
      y = margen;
    };

    const encabezado = () => {
      y = margen;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(30, 58, 95);
      doc.text("Alcaldía Bolivariana del Municipio Guásimos", margen, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text("Dirección de Recursos Humanos · Ficha del Empleado", margen, y + 5);
      doc.text(`Emitida: ${fechaEmision}`, ancho - margen, y + 5, { align: "right" });
      doc.setDrawColor(249, 115, 22);
      doc.setLineWidth(0.8);
      doc.line(margen, y + 8, ancho - margen, y + 8);
      y += 14;
    };

    const tituloSeccion = (titulo: string) => {
      if (y > alto - 30) nuevaPagina();
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(194, 65, 12);
      doc.text(titulo.toUpperCase(), margen, y);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.line(margen, y + 1.8, ancho - margen, y + 1.8);
      y += 7;
    };

    const campo = (etiqueta: string, valor: string) => {
      if (y > alto - 12) nuevaPagina();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text(etiqueta, margen, y);
      doc.setFontSize(9.5);
      doc.setTextColor(20);
      const lineas = doc.splitTextToSize(valor || "—", ancho - margen * 2 - 52) as string[];
      doc.text(lineas, margen + 52, y);
      y += Math.max(5, lineas.length * 4.6);
    };

    encabezado();

    // Empleado destacado.
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(20);
    doc.text(nombreCompleto(empleado), margen, y);
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(90);
    doc.text(
      `${empleado.cargo} · ${empleado.departamento} · ${empleado.estado}`,
      margen,
      y,
    );
    y += 9;

    const secciones: Array<[string, Array<[string, string]>]> = [
      ["Datos personales", datosPersonales],
      ["Datos laborales y bancarios", datosLaborales],
    ];
    for (const [titulo, campos] of secciones) {
      tituloSeccion(titulo);
      for (const [etiqueta, valor] of campos) campo(etiqueta, valor);
      y += 3;
    }

    tituloSeccion("Carga familiar");
    if (empleado.cargaFamiliar.length === 0) {
      campo("Familiares a cargo", "Sin carga familiar registrada");
    } else {
      empleado.cargaFamiliar.forEach((f, i) => {
        campo(
          `Familiar ${i + 1} · ${f.parentesco}`,
          `${f.nombre}${f.cedula ? ` · C.I. ${f.cedula}` : ""} · Nac. ${f.fechaNacimiento} · ${textoEdad(f.fechaNacimiento)}`,
        );
      });
      campo(
        "Hijos registrados",
        hijos.length > 0
          ? `${hijos.length} hijo(s) · edades: ${edadesHijo.map((e) => `${e} años`).join(", ")}`
          : "Sin hijos",
      );
    }
    y += 3;

    // Pie institucional y numeración de páginas.
    const paginas = doc.getNumberOfPages();
    for (let pagina = 1; pagina <= paginas; pagina++) {
      doc.setPage(pagina);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(150);
      doc.text(
        "Documento generado automáticamente por el Sistema de Nómina · Alcaldía Bolivariana del Municipio Guásimos",
        margen,
        alto - 8,
      );
      doc.text(`Página ${pagina} de ${paginas}`, ancho - margen, alto - 8, {
        align: "right",
      });
    }

    const slug = nombreCompleto(empleado)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();
    doc.save(`ficha-empleado-${slug || "sin-nombre"}.pdf`);
  };

  return (
    <>
    <ModalPortal>
    {/* Hoja de impresión: TODAS las secciones de la ficha en carta
        vertical. Oculta en pantalla; el CSS de impresión la muestra y
        oculta el resto de la interfaz (fondo oscuro, botones, tabs). */}
    <div className="ficha-print-sheet" aria-hidden="true">
      <div className="mx-auto w-full max-w-[190mm] bg-white text-slate-900">
        <div className="border-b-2 border-[#F97316] pb-3">
          <p className="text-[13px] font-bold uppercase leading-tight tracking-wide text-[#1e3a5f]">
            Alcaldía Bolivariana del Municipio Guásimos
          </p>
          <p className="mt-1 text-[10px] font-medium text-slate-500">
            Dirección de Recursos Humanos · Ficha del Empleado
          </p>
        </div>

        <div className="mt-4">
          <h1 className="text-[16px] font-bold leading-tight text-slate-900">
            {nombreCompleto(empleado)}
          </h1>
          <p className="mt-1 text-[11px] font-medium text-slate-600">
            {empleado.cargo} · {empleado.departamento} · {empleado.estado} · Emitida el {fechaEmision}
          </p>
        </div>

        <section className="mt-4">
          <h2 className="ficha-seccion-titulo border-b border-slate-300 pb-1 text-[11px] font-bold uppercase tracking-wide text-[#c2410c]">
            Datos personales
          </h2>
          <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
            {datosPersonales.map(([etiqueta, valor]) => (
              <div key={etiqueta} className="text-[10px] leading-snug">
                <dt className="font-medium uppercase tracking-wide text-slate-500">
                  {etiqueta}
                </dt>
                <dd className="mt-0.5 break-words font-semibold text-slate-900">
                  {valor}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-4">
          <h2 className="ficha-seccion-titulo border-b border-slate-300 pb-1 text-[11px] font-bold uppercase tracking-wide text-[#c2410c]">
            Datos laborales y bancarios
          </h2>
          <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
            {datosLaborales.map(([etiqueta, valor]) => (
              <div key={etiqueta} className="text-[10px] leading-snug">
                <dt className="font-medium uppercase tracking-wide text-slate-500">
                  {etiqueta}
                </dt>
                <dd className="mt-0.5 break-words font-semibold text-slate-900">
                  {valor}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-4">
          <h2 className="ficha-seccion-titulo border-b border-slate-300 pb-1 text-[11px] font-bold uppercase tracking-wide text-[#c2410c]">
            Carga familiar
          </h2>
          {empleado.cargaFamiliar.length > 0 ? (
            <table className="mt-2">
              <thead>
                <tr>
                  <th className="text-left">N°</th>
                  <th className="text-left">Nombre completo</th>
                  <th className="text-left">Parentesco</th>
                  <th className="text-left">Cédula</th>
                  <th className="text-left">Fecha de nacimiento</th>
                  <th className="text-left">Edad</th>
                </tr>
              </thead>
              <tbody>
                {empleado.cargaFamiliar.map((f, i) => (
                  <tr key={`${f.cedula}-${i}`}>
                    <td>{i + 1}</td>
                    <td>{f.nombre}</td>
                    <td>{f.parentesco}</td>
                    <td>{f.cedula || "—"}</td>
                    <td>{f.fechaNacimiento}</td>
                    <td>{textoEdad(f.fechaNacimiento)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-2 text-[10px] font-medium text-slate-600">
              Sin carga familiar registrada.
            </p>
          )}
          <p className="mt-1.5 text-[10px] font-medium text-slate-600">
            {hijos.length > 0
              ? `Hijos registrados: ${hijos.length} · edades: ${edadesHijo.map((e) => `${e} años`).join(", ")}`
              : "Sin hijos registrados."}
          </p>
        </section>

        <p className="mt-5 border-t border-slate-300 pt-2 text-center text-[8px] text-slate-500">
          Documento generado automáticamente por el Sistema de Nómina · Alcaldía Bolivariana del Municipio Guásimos ·
          Dirección de Recursos Humanos
        </p>
      </div>
    </div>

    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ficha-title"
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-black/60"
      >
        {/* Cabecera */}
        <div className="relative overflow-hidden border-b border-line px-5 py-5 sm:px-6">
          <div
            className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full opacity-60 blur-3xl"
            style={{ background: "radial-gradient(circle, rgba(249,115,22,0.20), transparent 70%)" }}
          />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <span className="gold-gradient flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-base font-bold text-navy-950 shadow-gold">
                {iniciales}
              </span>
              <div>
                <p className="section-label mb-1 text-gold/70">
                  Ficha del Empleado
                </p>
                <h2 id="ficha-title" className="text-lg font-semibold text-ink">
                  {nombreCompleto(empleado)}
                </h2>
                <p className="mt-0.5 text-sm text-muted">{empleado.cargo}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <StatusBadge status={empleado.estado} />
                  <span className="max-w-full break-words rounded-full border border-line px-2.5 py-1 text-xs font-medium text-muted">
                    Vinculación {empleado.tipoNomina}
                  </span>
                  <span className="rounded-full border border-line px-2.5 py-1 text-xs font-medium text-muted">
                    {empleado.departamento}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ficha"
              className="rounded-lg p-2 text-muted transition hover:bg-card hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Pestañas */}
        <div className="flex gap-1 overflow-x-auto border-b border-line bg-surface/30 px-3 py-3 sm:px-5">
          {secciones.map((sec, index) => {
            const Icon = sec.icon;
            const activo = seccion === index;
            return (
              <button
                key={sec.label}
                type="button"
                onClick={() => setSeccion(index)}
                className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  activo
                    ? "bg-gold/10 text-gold-light"
                    : "text-muted hover:bg-card/60 hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {sec.label}
              </button>
            );
          })}
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {seccion === 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Detalle label="Cédula de identidad" valor={empleado.cedula || "—"} icono={IdCard} />
              <Detalle label="Fecha de nacimiento" valor={empleado.fechaNacimiento || "—"} />
              <Detalle label="Edad" valor={textoEdad(empleado.fechaNacimiento)} />
              <Detalle label="Lugar de nacimiento" valor={empleado.lugarNacimiento || "—"} icono={MapPin} />
              <Detalle label="Estado civil" valor={empleado.estadoCivil || "—"} />
              <Detalle label="Género" valor={empleado.genero || "—"} />
              <Detalle label="Teléfono" valor={empleado.telefono || "—"} icono={Phone} />
              <Detalle label="Correo electrónico" valor={empleado.correo || "—"} icono={Mail} />
              <div className="sm:col-span-2">
                <Detalle label="Dirección de habitación" valor={empleado.direccion || "—"} icono={MapPin} />
              </div>
            </div>
          )}

          {seccion === 1 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Detalle label="Cargo" valor={empleado.cargo} />
              <Detalle label="Grado académico" valor={empleado.gradoAcademico} />
              <Detalle label="Oficina / Dependencia" valor={empleado.departamento} />
              <Detalle label="Tipo de vinculación" valor={empleado.tipoVinculacion || empleado.tipoNomina || "—"} />
              <Detalle label="Fecha de ingreso" valor={empleado.fechaIngreso || "—"} />
              <Detalle label="Antigüedad en la Alcaldía" valor={formatoTiempoServicio(tiempoServicio(empleado.fechaIngreso))} />
              <Detalle label="Años en otras instituciones" valor={formatoAniosOtras(empleado.antiguedadOtras)} />
              <Detalle label="Sueldo base" valor={formatoMoneda(empleado.sueldoBase)} />
              <Detalle label="Estatus" valor={empleado.estado} />
              <div className="sm:col-span-2 mt-1 border-t border-line pt-4">
                <p className="section-label mb-3 text-gold/70">Información bancaria</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Detalle label="Banco" valor={empleado.banco || "—"} />
                  <Detalle label="Tipo de cuenta" valor={empleado.tipoCuenta || "—"} />
                  <div className="sm:col-span-2">
                    <Detalle label="Número de cuenta" valor={empleado.numeroCuenta || "—"} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {seccion === 2 && (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">Familiares a cargo</h3>
                  <p className="mt-0.5 text-sm text-muted">
                    {empleado.cargaFamiliar.length} registro(s) asociado(s) a esta ficha
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-lg border border-gold/20 bg-gold/[0.06] px-2.5 py-1.5 text-xs font-semibold text-gold-light">
                    {empleado.cargaFamiliar.length} familiar(es)
                  </span>
                  <span
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      hijos.length > 0
                        ? "border-emerald-300 bg-emerald-100 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300"
                        : "border-line bg-surface/60 text-muted"
                    }`}
                  >
                    {hijos.length > 0 ? `Sí · ${hijos.length} hijo(s)` : "Sin hijos"}
                  </span>
                </div>
              </div>
              {hijos.length > 0 && (
                <p className="mb-3 text-xs text-subtle">
                  Edades de los hijos: {edadesHijo.map((edad) => `${edad} años`).join(", ")}
                </p>
              )}
              {empleado.cargaFamiliar.length > 0 ? (
                <div className="space-y-3">
                  {empleado.cargaFamiliar.map((f, index) => (
                    <div
                      key={`${f.cedula}-${index}`}
                      className="rounded-xl border border-line/80 bg-surface/50 p-4"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold/25 bg-gold/[0.07] text-sm font-semibold text-gold">
                          {index + 1}
                        </span>
                        <div>
                          <p className="text-base font-medium text-ink">{f.nombre}</p>
                          <p className="mt-0.5 text-xs text-muted">{f.parentesco}</p>
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line/70 pt-3 sm:grid-cols-3">
                        <Detalle label="Cédula" valor={f.cedula} />
                        <Detalle label="Fecha de nacimiento" valor={f.fechaNacimiento} />
                        <Detalle label="Edad" valor={textoEdad(f.fechaNacimiento)} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-line py-10 text-center">
                  <UsersRound className="mx-auto h-7 w-7 text-subtle" />
                  <p className="mt-3 text-sm font-medium text-muted">
                    Sin carga familiar registrada
                  </p>
                  <p className="mt-1 text-sm text-subtle">
                    Este empleado no tiene familiares a cargo declarados.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pie con acciones principales */}
        <div className="flex flex-col gap-3 border-t border-line bg-surface/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-subtle">Directorio oficial</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium text-muted transition hover:border-gold/40 hover:text-gold"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={imprimirFicha}
              title="Imprimir la ficha completa en tamaño carta vertical"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium text-muted transition hover:border-gold/40 hover:text-gold"
            >
              <Printer className="h-4 w-4" /> Imprimir
            </button>
            <button
              type="button"
              onClick={descargarFicha}
              title="Descargar la ficha completa en PDF (carta vertical)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2.5 text-sm font-medium text-muted transition hover:border-gold/40 hover:text-gold"
            >
              <FileDown className="h-4 w-4" /> Descargar
            </button>
            <button
              type="button"
              onClick={() => setConfirmandoBaja(true)}
              disabled={yaDesactivado}
              title={
                yaDesactivado
                  ? "Este registro ya está dado de baja"
                  : "Dar de baja al empleado"
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/[0.08] px-3.5 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-300"
            >
              <UserRoundMinus className="h-4 w-4" />
              {yaDesactivado ? "Desactivado" : "Desactivar"}
            </button>
            <button
              type="button"
              onClick={() => onEditar(empleado)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gold px-3.5 py-2.5 text-sm font-semibold text-navy-950 shadow-gold transition hover:bg-gold-light"
            >
              <Pencil className="h-4 w-4" /> Editar
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>

    {confirmandoBaja && (
      <ModalPortal>
      <div
        className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) setConfirmandoBaja(false);
        }}
      >
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="baja-title"
          className="flex max-h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-2xl shadow-black/60 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3 id="baja-title" className="text-base font-semibold text-ink">
                Confirmar baja del empleado
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Se desactivará el registro de{" "}
                <span className="font-semibold text-ink">
                  {nombreCompleto(empleado)}
                </span>{" "}
                ({empleado.cedula || "sin cédula registrada"}). El empleado dejará de estar activo en el
                sistema.
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmandoBaja(false)}
              className="rounded-lg border border-royal-700/40 px-4 py-2.5 text-sm font-medium text-royal-800 transition hover:border-royal-700 hover:bg-royal-700/10 dark:text-royal-200"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onDesactivar(empleado);
                setConfirmandoBaja(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700"
            >
              <UserRoundMinus className="h-4 w-4" /> Confirmar baja
            </button>
          </div>
        </div>
      </div>
      </ModalPortal>
    )}
    </>
  );
}
