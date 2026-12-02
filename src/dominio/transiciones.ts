// Tabla de transiciones válidas de una parte. Cualquier cambio de estado que no
// figure acá se rechaza con "transicion-invalida".
//
// | Desde      | Hacia      | Quién           | Efecto en stock / cupo                         |
// |------------|------------|-----------------|------------------------------------------------|
// | Pendiente  | Confirmada | Proveedor       | Reserva stock o cupo (si no alcanza, rechazo)  |
// | Pendiente  | Rechazada  | Proveedor       | Nada (todavía no reservaba)                    |
// | Pendiente  | Cancelada  | Cliente         | Nada (todavía no reservaba); es final          |
// | Confirmada | Rechazada  | Proveedor       | Devuelve lo reservado                          |
// | Confirmada | Lista      | Proveedor       | Sigue reservado (solo partes de productos)     |
// | Confirmada | Realizada  | Proveedor       | Pasa a consumido (partes con algún servicio)   |
// | Lista      | Entregada  | Ventas          | Pasa a consumido                               |
// | Rechazada  | Pendiente  | Cliente acepta  | Nueva versión con otro proveedor (reasignación)|
// |            |            | la propuesta    |                                                |
// | Entregada  | Liquidada  | Administración  | Ninguno; queda cerrada y no se edita           |
// | Realizada  | Liquidada  | Administración  | Ninguno; queda cerrada y no se edita           |
//
// Cancelar el pedido (Ventas o Cliente) no cambia el estado de sus partes: el pedido
// pasa a Cancelado y todo lo que reservaban sus partes se libera. Solo se puede
// cancelar si ninguna parte está Entregada, Realizada o Liquidada.
// La última parte sin cancelar no se cancela sola: en ese caso se cancela el pedido.
//
// Estado del pedido (derivado, salvo Cancelado):
//  - Cancelado: tiene cancelación registrada.
//  - Enviado:   todas sus partes vigentes (ni Rechazadas ni Canceladas) están Pendientes.
//  - Completo:  ninguna parte está Pendiente, Confirmada o Lista, y al menos una
//               está Entregada, Realizada o Liquidada.
//  - En curso:  cualquier otro caso.
//
// Stock y cupo (derivados, nunca guardados como contador):
//  - Reservado:  partes Confirmadas o Listas de pedidos no cancelados.
//  - Consumido:  partes Entregadas, Realizadas o Liquidadas.
//  - Disponible = ingresos de stock − reservado − consumido.
//  - Cupo de servicio de una semana = cupo semanal − (reservado + consumido) con
//    fecha de servicio en esa semana (lunes a domingo, America/Santiago).
import type { EstadoParte, Rol } from "./tipos";

export interface Transicion {
  desde: EstadoParte;
  hacia: EstadoParte;
  roles: Rol[];
  /** "producto": solo partes sin servicios; "servicio": partes con al menos un servicio. */
  soloPara?: "producto" | "servicio";
}

export const TRANSICIONES: Transicion[] = [
  { desde: "Pendiente", hacia: "Confirmada", roles: ["proveedor", "admin"] },
  { desde: "Pendiente", hacia: "Rechazada", roles: ["proveedor", "admin"] },
  { desde: "Pendiente", hacia: "Cancelada", roles: ["cliente"] },
  { desde: "Confirmada", hacia: "Rechazada", roles: ["proveedor", "admin"] },
  { desde: "Confirmada", hacia: "Lista", roles: ["proveedor", "admin"], soloPara: "producto" },
  { desde: "Confirmada", hacia: "Realizada", roles: ["proveedor", "admin"], soloPara: "servicio" },
  { desde: "Lista", hacia: "Entregada", roles: ["ventas", "admin"] },
  { desde: "Rechazada", hacia: "Pendiente", roles: ["cliente"] },
  { desde: "Entregada", hacia: "Liquidada", roles: ["admin"] },
  { desde: "Realizada", hacia: "Liquidada", roles: ["admin"] },
];

/** Estados que tienen stock o cupo tomado. */
export const ESTADOS_RESERVADO: EstadoParte[] = ["Confirmada", "Lista"];
export const ESTADOS_CONSUMIDO: EstadoParte[] = ["Entregada", "Realizada", "Liquidada"];
/** Estados que no se cobran: no suman al total del pedido. */
export const ESTADOS_SIN_COBRO: EstadoParte[] = ["Rechazada", "Cancelada"];
/** Estados que cuentan como venta confirmada (panel y listados usan la misma lista). */
export const ESTADOS_VENTA: EstadoParte[] = ["Confirmada", "Lista", "Realizada", "Entregada", "Liquidada"];
/** Estados que pueden entrar en una liquidación. */
export const ESTADOS_LIQUIDABLES: EstadoParte[] = ["Entregada", "Realizada"];

export function transicionValida(desde: EstadoParte, hacia: EstadoParte): Transicion | undefined {
  return TRANSICIONES.find((t) => t.desde === desde && t.hacia === hacia);
}
