"use client";

import { useEffect } from "react";
import { jsPDF } from "jspdf";
import {
  AlertTriangle,
  Calculator,
  Eye,
  FileDown,
  Loader2,
  Printer,
  ReceiptText,
  X,
} from "lucide-react";
import LogoOficial from "@/components/LogoOficial";
import ModalPortal from "@/components/ModalPortal";
import PlanillaNominaTable from "@/components/PlanillaNominaTable";
import { PORCENTAJES_PROFESIONALIZACION } from "@/lib/cargos";
import { fijarPaginaImpresion } from "@/lib/print";
import {
  formatoMoneda,
  PORCENTAJES_DEDUCCION,
  PORCENTAJE_ANTIGUEDAD_MAXIMO,
  PORCENTAJE_ANTIGUEDAD_POR_ANIO,
  PRIMA_POR_HIJO,
  type CalculoNomina,
} from "@/lib/nomina";

/** Formato compacto para la planilla PDF: 1.234,56 (sin "Bs."). */
function num(valor: number): string {
  const partes = Math.abs(valor).toFixed(2).split(".");
  const enteros = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${valor < 0 ? "-" : ""}${enteros},${partes[1]}`;
}

interface PayrollProcessModalProps {
  open: boolean;
  onClose: () => void;
  calculos: CalculoNomina[];
  periodo: string;
  fechaPago: string;
  onVerRecibo: (calculo: CalculoNomina) => void;
  onConfirmar: () => void;
  /** Indica que la nómina viaja al backend (`POST /nominas-periodos`). */
  procesando?: boolean;
  /** Error devuelto por el backend, si lo hay. */
  error?: string;
}

export default function PayrollProcessModal({
  open,
  onClose,
  calculos,
  periodo,
  fechaPago,
  onVerRecibo,
  onConfirmar,
  procesando = false,
  error = "",
}: PayrollProcessModalProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  /**
   * La PLANILLA DE NÓMINA imprime en CARTA HORIZONTAL (criterio del
   * ingeniero). La orientación se fija con `fijarPaginaImpresion`
   * mientras el modal está abierto y se vuelve a fijar justo antes de
   * `window.print()`. El resto del sistema fija su propia orientación.
   */
  useEffect(() => {
    if (!open) return;
    return fijarPaginaImpresion("landscape", "8mm");
  }, [open]);

  /** Imprime la planilla: garantiza la horizontal y abre el diálogo. */
  const imprimirPlanilla = () => {
    fijarPaginaImpresion("landscape", "8mm");
    window.print();
  };

  if (!open) return null;

  const totalBase = calculos.reduce((s, c) => s + c.sueldoBase, 0);
  const totalOtorgar = calculos.reduce((s, c) => s + c.montoAOtorgar, 0);
  const totalDeducciones = calculos.reduce((s, c) => s + c.totalDed, 0);
  const totalPagar = calculos.reduce((s, c) => s + c.montoAPagar, 0);

  const porcentajesProfesionalizacion = Object.values(
    PORCENTAJES_PROFESIONALIZACION,
  ).filter((porcentaje) => porcentaje > 0);
  const minimaProfesionalizacion = Math.round(
    Math.min(...porcentajesProfesionalizacion) * 100,
  );
  const maximaProfesionalizacion = Math.round(
    Math.max(...porcentajesProfesionalizacion) * 100,
  );

  const resumenes = [
    { label: "Empleados a pagar", valor: String(calculos.length) },
    { label: "Monto a otorgar", valor: formatoMoneda(totalOtorgar) },
    { label: "Total deducciones", valor: formatoMoneda(totalDeducciones) },
    { label: "Monto a pagar", valor: formatoMoneda(totalPagar), destacado: true },
  ];

  /**
   * Descarga la planilla completa como PDF en CARTA HORIZONTAL, igual
   * que la impresión (criterio del ingeniero: las 18 columnas se leen
   * mejor acostadas; nombre y apellido fusionados).
   */
  const descargarPlanilla = () => {
    if (!calculos.length) return;

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
    const ancho = doc.internal.pageSize.getWidth();
    const alto = doc.internal.pageSize.getHeight();
    const margen = 10;
    let y = 0;

    const encabezado = () => {
      // Fondo blanco explícito en cada hoja: el PDF es un documento claro
      // por definición, sin importar el tema activo en el navegador.
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, ancho, alto, "F");
      y = margen;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(30, 58, 95);
      doc.text("Alcaldía Bolivariana del Municipio Guásimos", margen, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text("Dirección de Recursos Humanos · Departamento de Nómina", margen, y + 4.5);
      doc.text(`Emitida: ${fechaPago}`, ancho - margen, y + 4.5, { align: "right" });
      doc.setDrawColor(249, 115, 22);
      doc.setLineWidth(0.8);
      doc.line(margen, y + 7, ancho - margen, y + 7);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(20);
      doc.text(`PLANILLA DE NÓMINA · ${periodo}`, margen, y + 13);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(90);
      doc.text(
        `${calculos.length} empleado(s) · Otorgar ${formatoMoneda(totalOtorgar)} · Deducciones ${formatoMoneda(totalDeducciones)} · Neto ${formatoMoneda(totalPagar)}`,
        margen,
        y + 18,
      );
      y += 24;
    };

    // Columnas de la planilla (mm): carta horizontal tiene ~259 mm
    // útiles, así que las columnas van holgadas y legibles.
    const columnas: Array<{
      etiqueta: string;
      ancho: number;
      valor: (c: CalculoNomina) => string;
      suma?: boolean;
    }> = [
      { etiqueta: "C.I.", ancho: 16, valor: (c) => c.cedula || "—", suma: false },
      { etiqueta: "Empleado", ancho: 40, valor: (c) => `${c.primerNombre} ${c.primerApellido}`, suma: false },
      { etiqueta: "Cargo", ancho: 24, valor: (c) => c.cargo, suma: false },
      { etiqueta: "Ingreso", ancho: 14, valor: (c) => c.fechaIngreso, suma: false },
      { etiqueta: "Sueldo", ancho: 14, valor: (c) => num(c.sueldoBase), suma: true },
      { etiqueta: "Quincena", ancho: 13, valor: (c) => num(c.quincena), suma: true },
      { etiqueta: "P.Prof", ancho: 13, valor: (c) => num(c.primaProfesionalizacion), suma: true },
      { etiqueta: "P.Antig", ancho: 12, valor: (c) => num(c.primaAntiguedad), suma: true },
      { etiqueta: "P.Hijo", ancho: 11, valor: (c) => num(c.primaPorHijo), suma: true },
      { etiqueta: "Otorgar", ancho: 14, valor: (c) => num(c.montoAOtorgar), suma: true },
      { etiqueta: "P.Mensual", ancho: 14, valor: (c) => num(c.pagoMensual), suma: true },
      { etiqueta: "S.S.O.", ancho: 11, valor: (c) => num(c.sso), suma: true },
      { etiqueta: "P.I.E.", ancho: 10, valor: (c) => num(c.pje), suma: true },
      { etiqueta: "F.A.O.V.", ancho: 11, valor: (c) => num(c.faov), suma: true },
      { etiqueta: "T.S.S.", ancho: 11, valor: (c) => num(c.tss), suma: true },
      { etiqueta: "T.Ded.", ancho: 13, valor: (c) => num(c.totalDed), suma: true },
      { etiqueta: "Neto", ancho: 14, valor: (c) => num(c.montoAPagar), suma: true },
    ];
    const xColumnas: number[] = [];
    let acumulado = margen;
    for (const columna of columnas) {
      xColumnas.push(acumulado);
      acumulado += columna.ancho;
    }

    const encabezadoTabla = () => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.2);
      doc.setTextColor(15, 23, 42);
      // Celdas de encabezado limpias: relleno claro institucional y borde
      // gris fino (sin arrastrar el trazo naranja grueso del título).
      doc.setFillColor(226, 232, 240);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.15);
      columnas.forEach((columna, i) => {
        doc.rect(xColumnas[i], y, columna.ancho, 5.5, "FD");
        doc.text(columna.etiqueta, xColumnas[i] + 1, y + 3.8, { maxWidth: columna.ancho - 1.8 });
      });
      y += 5.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(30);
    };

    const fila = (valores: string[], negrita = false) => {
      doc.setFont("helvetica", negrita ? "bold" : "normal");
      valores.forEach((valor, i) => {
        const alinearDerecha = i >= 4;
        doc.text(
          valor,
          alinearDerecha ? xColumnas[i] + columnas[i].ancho - 1 : xColumnas[i] + 1,
          y + 3.4,
          {
            align: alinearDerecha ? "right" : "left",
            maxWidth: columnas[i].ancho - 1.8,
          },
        );
      });
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.1);
      doc.line(margen, y + 4.4, ancho - margen, y + 4.4);
      y += 4.8;
    };

    encabezado();
    encabezadoTabla();
    for (const c of calculos) {
      if (y > alto - 16) {
        doc.addPage("letter", "landscape");
        encabezado();
        encabezadoTabla();
      }
      fila(columnas.map((columna) => columna.valor(c)));
    }

    // Totales por columna.
    if (y > alto - 12) {
      doc.addPage("letter", "landscape");
      encabezado();
      encabezadoTabla();
    }
    const sumas = columnas.map((columna, i) => {
      if (!columna.suma) return i === 1 ? `TOTALES · ${calculos.length}` : "";
      const total = calculos.reduce((s, c) => s + Number(columna.valor(c).replace(/\./g, "").replace(",", ".")), 0);
      return num(Math.round(total * 100) / 100);
    });
    doc.setFillColor(249, 115, 22);
    doc.rect(margen, y, ancho - margen * 2, 5, "F");
    doc.setTextColor(255, 255, 255);
    sumas.forEach((valor, i) => {
      if (!valor) return;
      const alinearDerecha = i >= 4;
      doc.text(
        valor,
        alinearDerecha ? xColumnas[i] + columnas[i].ancho - 0.8 : xColumnas[i] + 0.8,
        y + 3.4,
        { align: alinearDerecha ? "right" : "left", maxWidth: columnas[i].ancho - 1.4 },
      );
    });
    doc.setTextColor(30);

    // Pie institucional y numeración de páginas.
    const paginas = doc.getNumberOfPages();
    for (let pagina = 1; pagina <= paginas; pagina++) {
      doc.setPage(pagina);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(150);
      doc.text(
        "Documento generado automáticamente por el Sistema de Nómina · Alcaldía Bolivariana del Municipio Guásimos",
        margen,
        alto - 7,
      );
      doc.text(`Página ${pagina} de ${paginas}`, ancho - margen, alto - 7, { align: "right" });
    }

    const slug = periodo
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();
    doc.save(`planilla-nomina-${slug || "periodo"}.pdf`);
  };

  return (
    <ModalPortal>
      <div
        className="print-modal-root fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proceso-title"
        className="print-modal-dialog flex max-h-[94vh] w-full max-w-[1700px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-black/60"
      >
        <div className="no-print flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-gold">
              <Calculator className="h-5 w-5" />
            </span>
            <div>
              <h2 id="proceso-title" className="text-base font-semibold text-ink">
                Planilla de Nómina · Formato Oficial
              </h2>
              <p className="mt-0.5 text-sm text-muted">
                {periodo} · {calculos.length} empleados activos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar proceso"
            className="rounded-lg p-2 text-muted transition hover:bg-card hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="print-modal-body flex-1 overflow-y-auto bg-card/40 p-4 sm:p-6">
          {(error || procesando) && (
            <div
              className={`no-print mb-4 flex items-center gap-3 rounded-lg border px-4 py-3 text-sm ${
                error
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
                  : "border-gold/40 bg-gold/[0.08] text-gold-light"
              }`}
            >
              {error ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              )}
              {error || "Registrando el periodo y los pagos en el servidor…"}
            </div>
          )}
          <div className="print-target planilla-hoja mx-auto max-w-[1600px] rounded-xl bg-white p-4 text-slate-900 shadow-xl sm:p-5">
            {/* Cabecera institucional con logo oficial */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#F97316] pb-4">
              <div className="flex items-center gap-3">
                <LogoOficial width={80} height={45} className="h-14 w-[90px]" />
                <div>
                  <p className="text-sm font-bold uppercase leading-tight tracking-wide text-royal-700">
                    Alcaldía Bolivariana del Municipio Guásimos
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    Dirección de Recursos Humanos · Departamento de Nómina
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-base font-bold tracking-tight text-slate-900">
                  PLANILLA DE NÓMINA
                </p>
                <p className="mt-1 text-xs font-bold uppercase tracking-wider text-orange-600">
                  {periodo}
                </p>
                <p className="text-xs font-medium text-slate-500">
                  Fecha de pago: {fechaPago}
                </p>
              </div>
            </div>

            <div className="print-resumen mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {resumenes.map((r) => (
                <div
                  key={r.label}
                  className={`rounded-lg border px-3 py-2.5 ${
                    r.destacado
                      ? "border-orange-500 bg-orange-50"
                      : "border-slate-300 bg-slate-50"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {r.label}
                  </p>
                  <p
                    className={`mt-1 ${
                      r.destacado
                        ? "text-xl font-bold text-orange-700"
                        : "text-base font-bold text-slate-900"
                    }`}
                  >
                    {r.valor}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <PlanillaNominaTable
                calculos={calculos}
                variant="light"
                onVerRecibo={onVerRecibo}
              />
            </div>

            <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
              <ReceiptText className="mr-1 inline h-3 w-3 align-text-bottom" />
              Sueldo Base mensual según escala oficial · Quincena = 50% del Sueldo Base ·
              Profesionalización {minimaProfesionalizacion}% a {maximaProfesionalizacion}% según grado
              académico · Antigüedad {Math.round(PORCENTAJE_ANTIGUEDAD_POR_ANIO * 100)}% por año
              (máx. {Math.round(PORCENTAJE_ANTIGUEDAD_MAXIMO * 100)}%) · Prima por Hijo{" "}
              {formatoMoneda(PRIMA_POR_HIJO)} por hijo registrado (completa en cada quincena) ·
              Profesionalización y Antigüedad se otorgan por su mitad (monto mensual / 2) ·
              Monto a Otorgar = Quincena + primas de la quincena · Pago Mensual = Monto a Otorgar × 2 ·
              F.A.O.V. 1% del Pago Mensual y T.S.S. 3% del Pago Mensual sin
              profesionalización · Deducciones: S.S.O. y P.I.E.
              fijos por cargo · Los conceptos se
              calculan sin redondeos intermedios y cada total se cierra a 2 decimales · Base
              acumulada: {formatoMoneda(totalBase)}.
            </p>

            <div className="no-print mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Recibos individuales:
              </span>
              {calculos.map((c) => (
                <button
                  key={c.empleado.id}
                  type="button"
                  onClick={() => onVerRecibo(c)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-royal-500 hover:text-royal-700"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {c.primerNombre} {c.primerApellido}
                </button>
              ))}
            </div>

            <div className="print-firma mt-8 grid grid-cols-2 gap-8 text-center text-xs text-slate-500">
              <div className="border-t border-slate-400 pt-2">
                Elaborado por · Dirección de Recursos Humanos
              </div>
              <div className="border-t border-slate-400 pt-2">
                Aprobado por · Alcaldía Bolivariana de Guásimos
              </div>
            </div>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface/40 px-5 py-4 sm:px-6">
          <p className="hidden text-xs text-muted sm:block">
            {calculos.length} registros · La planilla imprime y descarga en carta horizontal.
          </p>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-ink transition hover:border-gold/40 hover:text-gold"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={imprimirPlanilla}
              className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-gold/50 hover:text-gold"
            >
              <Printer className="h-4 w-4" /> Imprimir planilla
            </button>
            <button
              type="button"
              onClick={descargarPlanilla}
              disabled={calculos.length === 0}
              className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-gold/50 hover:text-gold disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileDown className="h-4 w-4" /> Descargar PDF
            </button>
            <button
              type="button"
              onClick={onConfirmar}
              disabled={procesando || calculos.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-gold px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-gold transition hover:bg-gold-light disabled:cursor-wait disabled:opacity-60"
            >
              {procesando ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Calculator className="h-4 w-4" />
              )}
              {procesando ? "Procesando…" : "Confirmar y procesar"}
            </button>
          </div>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
}
