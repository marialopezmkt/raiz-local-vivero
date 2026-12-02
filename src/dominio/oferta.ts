// Reglas de una oferta nueva y filtros del catálogo.
import { NOMBRE_CATEGORIA, OFERTAS } from "./catalogo";
import { esEnteroPositivo } from "./dinero";
import type { Categoria, Entidades, Oferta } from "./tipos";

/** Lo que se escribe en el formulario. La categoría define si es producto (stock) o servicio (cupo semanal). */
export interface DatosOferta {
  proveedorId: string;
  nombre: string;
  categoria: Categoria;
  unidad: string;
  plazoDias: number;
  precio: number;
  /** Stock inicial (productos) o cupo por semana (servicios). */
  disponible: number;
  bajoConsumoAgua: boolean;
}

/** Problemas de los datos. Vacía = se puede guardar. */
export function problemasOferta(d: DatosOferta): string[] {
  const p: string[] = [];
  if (!d.nombre) p.push("Falta el nombre de la oferta.");
  if (!Object.keys(NOMBRE_CATEGORIA).includes(d.categoria)) p.push("Elegí la categoría.");
  if (!d.unidad) p.push("Falta la unidad.");
  if (!esEnteroPositivo(d.precio)) p.push("El precio tiene que ser un monto entero mayor que cero.");
  if (!esEnteroPositivo(d.plazoDias)) p.push("El plazo tiene que ser un número entero de días, mayor que cero.");
  if (!Number.isInteger(d.disponible) || d.disponible < 0)
    p.push(`${d.categoria === "servicio" ? "El cupo por semana" : "El stock"} tiene que ser un número entero, cero o mayor.`);
  return p;
}

/** Las ofertas guardadas antes de que existieran estos campos son las del encargo: se completan desde el catálogo. */
export function completarOfertas(ofertas: Oferta[]): Oferta[] {
  return ofertas.map((o) => ({
    ...o,
    pausada: o?.pausada ?? false,
    bajoConsumoAgua: o?.bajoConsumoAgua ?? OFERTAS.find((x) => x.id === o?.id)?.bajoConsumoAgua ?? false,
  }));
}

export interface FiltrosCatalogo {
  texto: string;
  categoria: Categoria | null;
  proveedorId: string | null;
  bajoConsumoAgua: boolean;
}

export const SIN_FILTROS: FiltrosCatalogo = { texto: "", categoria: null, proveedorId: null, bajoConsumoAgua: false };

/** Minúsculas y sin tildes, para buscar «graminea» y encontrar «Gramínea». */
const simplificar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Lo que ve la clienta: ofertas no pausadas que cumplen todos los filtros y contienen todas las palabras buscadas. */
export function filtrarCatalogo(e: Entidades, f: FiltrosCatalogo): Oferta[] {
  const palabras = simplificar(f.texto).split(/\s+/).filter(Boolean);
  return e.ofertas.filter((o) => {
    if (o.pausada) return false;
    if (f.categoria && o.categoria !== f.categoria) return false;
    if (f.proveedorId && o.proveedorId !== f.proveedorId) return false;
    if (f.bajoConsumoAgua && !o.bajoConsumoAgua) return false;
    const proveedor = e.proveedores.find((p) => p.id === o.proveedorId);
    const donde = simplificar(`${o.nombre} ${o.unidad} ${proveedor?.nombre ?? ""}`);
    return palabras.every((p) => donde.includes(p));
  });
}
