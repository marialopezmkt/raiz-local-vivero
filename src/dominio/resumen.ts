// Texto del pedido para compartir por WhatsApp. No lleva dirección, correo ni RUT.
import { NOMBRE_REGION, SEDES } from "./catalogo";
import { formatearCLP } from "./dinero";
import { estadoPedido, partesDePedido, subtotalLinea, totalPedido } from "./reglas";
import { formatearFecha } from "./reloj";
import type { Entidades, Pedido } from "./tipos";
import { ESTADOS_SIN_COBRO } from "./transiciones";

/** Estado general, cada parte con su proveedor y estado, y el total. Los asteriscos son negrita en WhatsApp. */
export function resumenPedido(e: Entidades, pedido: Pedido): string {
  const partes = partesDePedido(e, pedido.id);
  const total = totalPedido(pedido, partes);
  const en = pedido.entrega;
  const entrega = en.modo === "retiro" ? `retiro en ${SEDES.find((s) => s.id === en.sedeId)?.nombre ?? en.sedeId}` : `despacho a ${en.comuna} (${NOMBRE_REGION[en.region]})`;
  return [
    `*Raíz Local · Pedido N.º ${pedido.numero}*`,
    `Estado: ${estadoPedido(pedido, partes)} · ${pedido.pago ? "Pagado" : "Sin pagar"}`,
    ...partes.flatMap((p) => [
      "",
      `*${e.proveedores.find((x) => x.id === p.proveedorId)?.nombre ?? p.proveedorId}: ${p.estado}*${ESTADOS_SIN_COBRO.includes(p.estado) ? " (no se cobra)" : ""}`,
      ...p.lineas.map((l) => `- ${l.cantidad} × ${l.nombre} (${l.unidad})${l.fechaServicio ? `, ${formatearFecha(l.fechaServicio)}` : ""}: ${formatearCLP(subtotalLinea(l))}`),
    ]),
    "",
    `Entrega: ${entrega}`,
    `Despacho: ${total.despacho === 0 ? "gratis" : formatearCLP(total.despacho)}`,
    `*Total: ${formatearCLP(total.total)}*`,
  ].join("\n");
}

/** Sin número: WhatsApp le pregunta a la persona a quién mandarlo. */
export const enlaceWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
