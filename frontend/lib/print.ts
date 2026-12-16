/**
 * Orientación de la hoja al imprimir. `@page` no admite selectores, así
 * que cada documento inyecta su propia regla con un id fijo mientras
 * está abierto. Una única regla activa evita el conflicto de cascada
 * entre estilos globales y dinámicos (que hacía ganar la vertical).
 */
export type OrientacionPapel = "portrait" | "landscape";

const ID_PAGINA_IMPRESION = "page-setup-impresion";

/**
 * Fija tamaño carta, orientación y margen para la próxima impresión.
 * Devuelve la función de limpieza para retirar la regla al cerrar.
 */
export function fijarPaginaImpresion(
  orientacion: OrientacionPapel,
  margen = "12mm",
): () => void {
  if (typeof document === "undefined") return () => {};

  let estilo = document.getElementById(ID_PAGINA_IMPRESION) as HTMLStyleElement | null;
  if (!estilo) {
    estilo = document.createElement("style");
    estilo.id = ID_PAGINA_IMPRESION;
    estilo.media = "print";
    document.head.appendChild(estilo);
  }
  estilo.textContent = `@page { size: letter ${orientacion}; margin: ${margen}; }`;

  return () => {
    document.getElementById(ID_PAGINA_IMPRESION)?.remove();
  };
}
