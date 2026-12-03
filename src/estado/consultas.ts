// Consultas de lectura que usan varias pantallas.
import { fechaMinimaServicio, cupoDe, stockDe } from "@/dominio/reglas";
import type { Entidades, EstadoV2, Instante, Oferta } from "@/dominio/tipos";

export const nombreProveedor = (e: Entidades, id: string) => e.proveedores.find((p) => p.id === id)?.nombre ?? id;
export const nombreCliente = (e: Entidades, id: string) => e.clientes.find((c) => c.id === id)?.nombre ?? id;
export const nombreActor = (e: Entidades, id: string | null) => (id ? (e.actores.find((a) => a.id === id)?.nombre ?? id) : "");
export const esPropio = (e: Entidades, proveedorId: string) => e.proveedores.find((p) => p.id === proveedorId)?.esPropio ?? false;

export function describirDatos(estado: EstadoV2): string {
  const e = estado.entidades;
  return `${e.pedidos.length} pedidos, ${e.partes.length} partes, ${e.liquidaciones.length} liquidaciones, ${estado.comandos.length} comandos`;
}

export interface Disponibilidad {
  agotada: boolean;
  /** «Disponible: 19» / «Sin stock» / «Semana del 07/12: quedan 5 de 6» / «Semana completa». */
  texto: string;
  maximo: number;
}

/** Disponibilidad que se muestra en el catálogo. Para servicios, la semana de la primera fecha posible. */
export function disponibilidad(e: Entidades, oferta: Oferta, ahora: Instante, fecha?: string): Disponibilidad {
  if (oferta.tipo === "producto") {
    const { disponible } = stockDe(e, oferta.id);
    return disponible > 0
      ? { agotada: false, texto: `Disponible: ${disponible}`, maximo: disponible }
      : { agotada: true, texto: "Sin stock", maximo: 0 };
  }
  const dia = fecha ?? fechaMinimaServicio(ahora, e.configuracion);
  const cupo = cupoDe(e, oferta, dia);
  const [a, m, d] = cupo.semana.split("-");
  const semana = `semana del ${d}/${m}/${a}`;
  return cupo.disponible > 0
    ? { agotada: false, texto: `Cupo ${semana}: quedan ${cupo.disponible} de ${cupo.capacidad}`, maximo: cupo.disponible }
    : { agotada: true, texto: `Semana completa (${semana})`, maximo: 0 };
}

/** «1 día», «2 días». */
export const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
