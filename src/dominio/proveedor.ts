// Reglas de los datos de un proveedor. Las usan el motor (alta y edición) y la
// validación de lo guardado y de las copias.
import { NOMBRE_CATEGORIA, PROVEEDORES } from "./catalogo";
import { problemaRut } from "./rut";
import type { Categoria, Proveedor } from "./tipos";

/** Lo que se escribe en el formulario. */
export interface DatosProveedor {
  nombre: string;
  rut: string;
  rubro: Categoria;
  email: string;
  comuna: string;
}

/** Problemas de los datos, contra el resto de los proveedores. Vacía = se puede guardar. */
export function problemasProveedor(d: DatosProveedor, otros: Proveedor[]): string[] {
  const p: string[] = [];
  if (!d.nombre) p.push("Falta el nombre comercial.");
  const rut = problemaRut(d.rut);
  const repetido = otros.find((x) => x.rut === d.rut);
  if (rut) p.push(rut);
  else if (repetido) p.push(`El RUT ${d.rut} ya es de ${repetido.nombre}.`);
  if (!Object.keys(NOMBRE_CATEGORIA).includes(d.rubro)) p.push("Elegí el rubro.");
  if (!/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(d.email)) p.push("El correo no es válido: tiene que ser como nombre@example.com.");
  if (!d.comuna) p.push("Falta la comuna.");
  return p;
}

/**
 * Los datos guardados antes de que existieran rubro, comuna y revisión solo tienen los
 * proveedores de ejemplo: se completan desde el catálogo, sin tocar lo que ya tenían.
 */
export function completarProveedores(proveedores: Proveedor[]): Proveedor[] {
  return proveedores.map((p) => ({ ...PROVEEDORES.find((x) => x.id === p?.id), ...p }));
}
