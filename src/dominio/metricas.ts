// Métricas derivadas. El panel y los listados usan las MISMAS funciones de filtro,
// así que siempre coinciden. Cuando no hay datos aplicables se devuelve null y la
// interfaz muestra «Sin datos» (nunca 0% ni promedio 0 inventados).
import { horasEntre, periodoDe, sumarMeses } from "./reloj";
import { totalesDe } from "./reglas";
import type { Entidades, EstadoParte, Parte, Pedido, Periodo } from "./tipos";
import { ESTADOS_VENTA } from "./transiciones";

export const TODOS_LOS_ESTADOS: EstadoParte[] = ["Pendiente", "Confirmada", "Rechazada", "Lista", "Realizada", "Entregada", "Liquidada", "Cancelada"];

export interface FiltroVentas {
  /** Mes de creación del pedido; null = todos. */
  periodo: Periodo | null;
  /** null = todos los proveedores. */
  proveedorId: string | null;
}

export const SIN_FILTRO: FiltroVentas = { periodo: null, proveedorId: null };

/** Partes de pedidos no cancelados que cumplen el filtro. Base común de panel y listados. */
export function partesFiltradas(e: Entidades, filtro: FiltroVentas): { parte: Parte; pedido: Pedido }[] {
  const zona = e.configuracion.zonaHoraria;
  const pedidos = new Map(e.pedidos.map((p) => [p.id, p]));
  const resultado: { parte: Parte; pedido: Pedido }[] = [];
  for (const parte of e.partes) {
    const pedido = pedidos.get(parte.pedidoId);
    if (!pedido || pedido.cancelacion) continue;
    if (filtro.periodo && periodoDe(pedido.creado, zona) !== filtro.periodo) continue;
    if (filtro.proveedorId && parte.proveedorId !== filtro.proveedorId) continue;
    resultado.push({ parte, pedido });
  }
  return resultado;
}

export interface FilaPedido {
  pedido: Pedido;
  partes: Parte[];
  /** Partes Confirmadas o posteriores (del proveedor filtrado, si hay filtro). */
  venta: number;
  comision: number;
  partesPorEstado: Record<EstadoParte, number>;
}

/** Filas del listado de pedidos de Ventas (sin cancelados), con el mismo filtro que el panel. */
export function filasPedidos(e: Entidades, filtro: FiltroVentas): FilaPedido[] {
  const filas = new Map<string, FilaPedido>();
  for (const { parte, pedido } of partesFiltradas(e, filtro)) {
    let fila = filas.get(pedido.id);
    if (!fila) {
      fila = { pedido, partes: [], venta: 0, comision: 0, partesPorEstado: Object.fromEntries(TODOS_LOS_ESTADOS.map((s) => [s, 0])) as Record<EstadoParte, number> };
      filas.set(pedido.id, fila);
    }
    fila.partes.push(parte);
    fila.partesPorEstado[parte.estado] += 1;
    if (ESTADOS_VENTA.includes(parte.estado)) {
      const t = totalesDe(parte.lineas);
      fila.venta += t.bruto;
      fila.comision += t.comision;
    }
  }
  return [...filas.values()].sort((a, b) => b.pedido.numero - a.pedido.numero);
}

export interface ResumenVentas {
  /** Suma de partes Confirmadas o posteriores (sin despacho). */
  ventaTotal: number;
  comision: number;
  ventaPropia: number;
  ventaTerceros: number;
  pedidosConVenta: number;
  /** null si no hay pedidos con venta. */
  ticketPromedio: number | null;
  partesPorEstado: Record<EstadoParte, number>;
}

export function resumenVentas(e: Entidades, filtro: FiltroVentas): ResumenVentas {
  const propios = new Set(e.proveedores.filter((p) => p.esPropio).map((p) => p.id));
  const partesPorEstado = Object.fromEntries(TODOS_LOS_ESTADOS.map((s) => [s, 0])) as Record<EstadoParte, number>;
  let ventaTotal = 0;
  let comision = 0;
  let ventaPropia = 0;
  const pedidosConVenta = new Set<string>();
  for (const { parte } of partesFiltradas(e, filtro)) {
    partesPorEstado[parte.estado] += 1;
    if (!ESTADOS_VENTA.includes(parte.estado)) continue;
    const t = totalesDe(parte.lineas);
    ventaTotal += t.bruto;
    comision += t.comision;
    if (propios.has(parte.proveedorId)) ventaPropia += t.bruto;
    pedidosConVenta.add(parte.pedidoId);
  }
  return {
    ventaTotal,
    comision,
    ventaPropia,
    ventaTerceros: ventaTotal - ventaPropia,
    pedidosConVenta: pedidosConVenta.size,
    ticketPromedio: pedidosConVenta.size > 0 ? Math.round(ventaTotal / pedidosConVenta.size) : null,
    partesPorEstado,
  };
}

export interface MetricaProveedor {
  proveedorId: string;
  respuestas: number;
  rechazos: number;
  /** Fracción 0..1; null si el proveedor todavía no respondió ninguna parte. */
  tasaRechazo: number | null;
  confirmaciones: number;
  /** null si no confirmó ninguna parte. */
  horasConfirmacion: number | null;
}

/**
 * Tasa de rechazo y horas promedio de confirmación por proveedor. Cuenta cada
 * versión de cada parte (la vigente y las del historial), así un rechazo sigue
 * contando aunque la parte después se haya reasignado a otro proveedor.
 */
export function metricasProveedores(e: Entidades): MetricaProveedor[] {
  const acumulado = new Map(e.proveedores.map((p) => [p.id, { respuestas: 0, rechazos: 0, confirmaciones: 0, horas: 0 }]));
  for (const parte of e.partes) {
    const versiones = [...parte.historial, parte];
    for (const v of versiones) {
      const a = acumulado.get(v.proveedorId);
      if (!a) continue;
      if (v.confirmadaEn || v.rechazadaEn) a.respuestas += 1;
      if (v.rechazadaEn) a.rechazos += 1;
      if (v.confirmadaEn) {
        a.confirmaciones += 1;
        a.horas += horasEntre(v.asignadaEn, v.confirmadaEn);
      }
    }
  }
  return e.proveedores.map((p) => {
    const a = acumulado.get(p.id)!;
    return {
      proveedorId: p.id,
      respuestas: a.respuestas,
      rechazos: a.rechazos,
      tasaRechazo: a.respuestas > 0 ? a.rechazos / a.respuestas : null,
      confirmaciones: a.confirmaciones,
      horasConfirmacion: a.confirmaciones > 0 ? Math.round((a.horas / a.confirmaciones) * 10) / 10 : null,
    };
  });
}

export interface OfertaTop {
  ofertaId: string;
  nombre: string;
  cantidad: number;
  monto: number;
}

/** Ofertas con más venta (monto) entre las partes que cuentan como venta. */
export function topOfertas(e: Entidades, filtro: FiltroVentas, cuantas = 5): OfertaTop[] {
  const mapa = new Map<string, OfertaTop>();
  for (const { parte } of partesFiltradas(e, filtro)) {
    if (!ESTADOS_VENTA.includes(parte.estado)) continue;
    for (const l of parte.lineas) {
      const previo = mapa.get(l.ofertaId) ?? { ofertaId: l.ofertaId, nombre: l.nombre, cantidad: 0, monto: 0 };
      previo.cantidad += l.cantidad;
      previo.monto += l.cantidad * l.precioUnitario;
      mapa.set(l.ofertaId, previo);
    }
  }
  return [...mapa.values()].sort((a, b) => b.monto - a.monto || a.nombre.localeCompare(b.nombre)).slice(0, cuantas);
}

/** Venta y comisión de los últimos N meses terminando en `hasta` (por mes de creación del pedido). */
export function serieMensual(e: Entidades, hasta: Periodo, meses = 6, proveedorId: string | null = null) {
  const periodos = Array.from({ length: meses }, (_, i) => sumarMeses(hasta, i - meses + 1));
  return periodos.map((periodo) => {
    const r = resumenVentas(e, { periodo, proveedorId });
    return { periodo, venta: r.ventaTotal, comision: r.comision };
  });
}
