// Liquidaciones: qué partes entran, cuánto se le paga a cada proveedor y el CSV.
import { formatearFecha, nombrePeriodo, periodoDe, fechaLocal } from "./reloj";
import { totalesDe } from "./reglas";
import type { Ajuste, Entidades, Liquidacion, LineaLiquidacion, Periodo } from "./tipos";
import { ESTADOS_LIQUIDABLES } from "./transiciones";

/**
 * Partes que entrarían hoy en la liquidación de un proveedor para un período:
 * Entregadas o Realizadas dentro del período, de pedidos pagados y no cancelados.
 * Una parte Liquidada ya no cumple la condición, así que no puede volver a entrar.
 */
export function partesLiquidables(e: Entidades, proveedorId: string, periodo: Periodo): LineaLiquidacion[] {
  const zona = e.configuracion.zonaHoraria;
  const pedidos = new Map(e.pedidos.map((p) => [p.id, p]));
  return e.partes
    .filter((p) => {
      const pedido = pedidos.get(p.pedidoId);
      return (
        p.proveedorId === proveedorId &&
        ESTADOS_LIQUIDABLES.includes(p.estado) &&
        p.cerradaEn !== null &&
        periodoDe(p.cerradaEn, zona) === periodo &&
        pedido !== undefined &&
        pedido.pago !== null &&
        pedido.cancelacion === null
      );
    })
    .map((p) => {
      const t = totalesDe(p.lineas);
      return { parteId: p.id, pedidoId: p.pedidoId, bruto: t.bruto, comision: t.comision, neto: t.neto };
    })
    .sort((a, b) => a.parteId.localeCompare(b.parteId, "es", { numeric: true }));
}

/** Partes Entregadas/Realizadas del período que NO entran, con el motivo (para explicarlo en pantalla). */
export function partesExcluidas(e: Entidades, proveedorId: string, periodo: Periodo): { parteId: string; motivo: string }[] {
  const zona = e.configuracion.zonaHoraria;
  const pedidos = new Map(e.pedidos.map((p) => [p.id, p]));
  return e.partes
    .filter((p) => p.proveedorId === proveedorId && ESTADOS_LIQUIDABLES.includes(p.estado) && p.cerradaEn && periodoDe(p.cerradaEn, zona) === periodo)
    .flatMap((p) => {
      const pedido = pedidos.get(p.pedidoId);
      if (pedido?.cancelacion) return [{ parteId: p.id, motivo: "El pedido está cancelado." }];
      if (!pedido?.pago) return [{ parteId: p.id, motivo: "El pedido todavía no está pagado." }];
      return [];
    });
}

export function sumarLineas(lineas: LineaLiquidacion[]) {
  return lineas.reduce(
    (s, l) => ({ bruto: s.bruto + l.bruto, comision: s.comision + l.comision, neto: s.neto + l.neto }),
    { bruto: 0, comision: 0, neto: 0 },
  );
}

export function ajustesDe(e: Entidades, liquidacionId: string): Ajuste[] {
  return e.ajustes.filter((a) => a.liquidacionId === liquidacionId);
}

/** La liquidación no se edita; su revisión sube con cada ajuste vinculado. */
export function revisionLiquidacion(e: Entidades, liquidacionId: string): number {
  return 1 + ajustesDe(e, liquidacionId).length;
}

/** Neto a pagar = neto cerrado + ajustes autorizados. */
export function netoConAjustes(e: Entidades, liq: Liquidacion): number {
  return liq.neto + ajustesDe(e, liq.id).reduce((s, a) => s + a.monto, 0);
}

function celda(v: string | number): string {
  const s = String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV de una liquidación (separador ";" para que Excel en español lo abra en columnas).
 * Montos en pesos enteros, sin formato, para que se puedan sumar.
 */
export function csvLiquidacion(e: Entidades, liq: Liquidacion): string {
  const proveedor = e.proveedores.find((p) => p.id === liq.proveedorId)!;
  const zona = e.configuracion.zonaHoraria;
  const pedidos = new Map(e.pedidos.map((p) => [p.id, p]));
  const partes = new Map(e.partes.map((p) => [p.id, p]));
  const filas: (string | number)[][] = [
    ["Liquidación", liq.numero],
    ["Proveedor", proveedor.nombre],
    ["Período", nombrePeriodo(liq.periodo)],
    ["Confirmada", formatearFecha(fechaLocal(liq.confirmada, zona))],
    [],
    ["Pedido", "Parte", "Cerrada el", "Bruto CLP", "Comisión CLP", "Neto CLP"],
  ];
  for (const l of liq.lineas) {
    const parte = partes.get(l.parteId);
    const cerrada = parte?.cerradaEn ? formatearFecha(fechaLocal(parte.cerradaEn, zona)) : "";
    filas.push([`N.º ${pedidos.get(l.pedidoId)?.numero ?? l.pedidoId}`, l.parteId, cerrada, l.bruto, l.comision, l.neto]);
  }
  filas.push(["Total", "", "", liq.bruto, liq.comision, liq.neto]);
  const ajustes = ajustesDe(e, liq.id);
  if (ajustes.length > 0) {
    filas.push([]);
    filas.push(["Ajuste", "Motivo", "Fecha", "", "", "Monto CLP"]);
    for (const a of ajustes) filas.push([a.id, a.motivo, formatearFecha(fechaLocal(a.instante, zona)), "", "", a.monto]);
    filas.push(["Neto con ajustes", "", "", "", "", netoConAjustes(e, liq)]);
  }
  return filas.map((f) => f.map(celda).join(";")).join("\n");
}
