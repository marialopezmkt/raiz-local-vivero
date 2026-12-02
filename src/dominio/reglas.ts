// Reglas de negocio puras: cálculos derivados y validaciones. Nada de esto se guarda.
import { COMUNAS_REGION, NOMBRE_REGION } from "./catalogo";
import { comisionDe, formatearCLP } from "./dinero";
import { fechaLocal, formatearFecha, lunesDe, sumarDias } from "./reloj";
import type {
  Configuracion,
  Entidades,
  Entrega,
  EstadoPedido,
  FechaISO,
  Instante,
  Linea,
  Oferta,
  Parte,
  Pedido,
  Proveedor,
  VersionOferta,
} from "./tipos";
import { ESTADOS_CONSUMIDO, ESTADOS_RESERVADO, ESTADOS_SIN_COBRO } from "./transiciones";

// ---------- Ofertas y comisiones ----------

export function precioVigente(oferta: Oferta): VersionOferta {
  return oferta.versiones[oferta.versiones.length - 1];
}

/** Porcentaje que se congela en la línea. Lo propio del vivero no paga comisión. */
export function comisionBpsPara(oferta: Oferta, proveedor: Proveedor, config: Configuracion): number {
  return proveedor.esPropio ? 0 : config.comisionesBps[oferta.categoria];
}

// ---------- Totales ----------

export function subtotalLinea(l: Linea): number {
  return l.cantidad * l.precioUnitario;
}

export function comisionLinea(l: Linea): number {
  return comisionDe(subtotalLinea(l), l.comisionBps);
}

export interface Totales {
  bruto: number;
  comision: number;
  neto: number;
}

/** Bruto, comisión y neto de un conjunto de líneas (comisión redondeada por línea). */
export function totalesDe(lineas: Linea[]): Totales {
  const bruto = lineas.reduce((s, l) => s + subtotalLinea(l), 0);
  const comision = lineas.reduce((s, l) => s + comisionLinea(l), 0);
  return { bruto, comision, neto: bruto - comision };
}

/** "servicio" si la parte tiene al menos un servicio (se marca Realizada); si no, "producto" (se marca Lista). */
export function tipoParte(p: { lineas: Linea[] }): "producto" | "servicio" {
  return p.lineas.some((l) => l.tipo === "servicio") ? "servicio" : "producto";
}

export function partesDePedido(e: Entidades, pedidoId: string): Parte[] {
  return e.partes.filter((p) => p.pedidoId === pedidoId);
}

/** Total del pedido = suma de sus partes vigentes (las rechazadas y las canceladas no se cobran) + despacho. */
export function totalPedido(pedido: Pedido, partes: Parte[]): { partes: number; despacho: number; total: number } {
  const suma = partes.filter((p) => !ESTADOS_SIN_COBRO.includes(p.estado)).reduce((s, p) => s + totalesDe(p.lineas).bruto, 0);
  return { partes: suma, despacho: pedido.costoDespacho, total: suma + pedido.costoDespacho };
}

export function estadoPedido(pedido: Pedido, partes: Parte[]): EstadoPedido {
  if (pedido.cancelacion) return "Cancelado";
  const vigentes = partes.filter((p) => !ESTADOS_SIN_COBRO.includes(p.estado));
  if (vigentes.length > 0 && vigentes.every((p) => p.estado === "Pendiente")) return "Enviado";
  const abiertas = partes.some((p) => p.estado === "Pendiente" || p.estado === "Confirmada" || p.estado === "Lista");
  const cerradas = partes.some((p) => ESTADOS_CONSUMIDO.includes(p.estado));
  if (!abiertas && cerradas) return "Completo";
  return "En curso";
}

// ---------- Stock y cupo (derivados) ----------

function pedidosCancelados(e: Entidades): Set<string> {
  return new Set(e.pedidos.filter((p) => p.cancelacion).map((p) => p.id));
}

export interface Stock {
  ingresado: number;
  reservado: number;
  consumido: number;
  disponible: number;
}

/** Stock de un producto: ingresos − reservado (Confirmada/Lista) − consumido (Entregada/Realizada/Liquidada). */
export function stockDe(e: Entidades, ofertaId: string): Stock {
  const cancelados = pedidosCancelados(e);
  const ingresado = e.ingresosStock.filter((i) => i.ofertaId === ofertaId).reduce((s, i) => s + i.cantidad, 0);
  let reservado = 0;
  let consumido = 0;
  for (const p of e.partes) {
    const reserva = ESTADOS_RESERVADO.includes(p.estado);
    const consume = ESTADOS_CONSUMIDO.includes(p.estado);
    if (!reserva && !consume) continue;
    if (cancelados.has(p.pedidoId) && !consume) continue;
    for (const l of p.lineas) {
      if (l.ofertaId !== ofertaId) continue;
      if (reserva) reservado += l.cantidad;
      else consumido += l.cantidad;
    }
  }
  return { ingresado, reservado, consumido, disponible: ingresado - reservado - consumido };
}

export interface Cupo {
  /** Lunes de la semana. */
  semana: FechaISO;
  capacidad: number;
  tomado: number;
  disponible: number;
}

/** Cupo de un servicio en la semana de la fecha dada. Cada semana tiene su propio contador derivado. */
export function cupoDe(e: Entidades, oferta: Oferta, fecha: FechaISO): Cupo {
  const semana = lunesDe(fecha);
  const cancelados = pedidosCancelados(e);
  let tomado = 0;
  for (const p of e.partes) {
    const reserva = ESTADOS_RESERVADO.includes(p.estado);
    const consume = ESTADOS_CONSUMIDO.includes(p.estado);
    if (!reserva && !consume) continue;
    if (cancelados.has(p.pedidoId) && !consume) continue;
    for (const l of p.lineas) {
      if (l.ofertaId === oferta.id && l.fechaServicio && lunesDe(l.fechaServicio) === semana) tomado += l.cantidad;
    }
  }
  const capacidad = oferta.cupoSemanal ?? 0;
  return { semana, capacidad, tomado, disponible: Math.max(0, capacidad - tomado) };
}

/** Cantidades por oferta (productos) y por oferta+semana (servicios) de un conjunto de líneas. */
export function necesidades(lineas: { ofertaId: string; cantidad: number; fechaServicio: FechaISO | null }[]) {
  const productos = new Map<string, number>();
  const servicios = new Map<string, { ofertaId: string; fecha: FechaISO; cantidad: number }>();
  for (const l of lineas) {
    if (l.fechaServicio) {
      const clave = `${l.ofertaId}|${lunesDe(l.fechaServicio)}`;
      const previo = servicios.get(clave);
      servicios.set(clave, { ofertaId: l.ofertaId, fecha: l.fechaServicio, cantidad: (previo?.cantidad ?? 0) + l.cantidad });
    } else {
      productos.set(l.ofertaId, (productos.get(l.ofertaId) ?? 0) + l.cantidad);
    }
  }
  return { productos, servicios };
}

/** Verifica que haya stock y cupo para todas las líneas. Devuelve el primer problema o null. */
export function faltante(
  e: Entidades,
  lineas: { ofertaId: string; cantidad: number; fechaServicio: FechaISO | null }[],
): { codigo: "sin-stock" | "sin-cupo"; mensaje: string } | null {
  const { productos, servicios } = necesidades(lineas);
  for (const [ofertaId, cantidad] of productos) {
    const oferta = e.ofertas.find((o) => o.id === ofertaId)!;
    const { disponible } = stockDe(e, ofertaId);
    if (disponible < cantidad) {
      return {
        codigo: "sin-stock",
        mensaje:
          disponible <= 0
            ? `${oferta.nombre}: sin stock.`
            : `${oferta.nombre}: quedan ${disponible} y se necesitan ${cantidad}.`,
      };
    }
  }
  for (const { ofertaId, fecha, cantidad } of servicios.values()) {
    const oferta = e.ofertas.find((o) => o.id === ofertaId)!;
    const cupo = cupoDe(e, oferta, fecha);
    if (cupo.disponible < cantidad) {
      return {
        codigo: "sin-cupo",
        mensaje:
          cupo.disponible === 0
            ? `${oferta.nombre}: semana completa (semana del ${formatearFecha(cupo.semana)}).`
            : `${oferta.nombre}: en la semana del ${formatearFecha(cupo.semana)} quedan ${cupo.disponible} y se necesitan ${cantidad}.`,
      };
    }
  }
  return null;
}

// ---------- Despacho y servicios ----------

/** Retiro gratis; despacho gratis desde el umbral; si no, costo por región. */
export function costoDespacho(entrega: Entrega, subtotal: number, config: Configuracion): number {
  if (entrega.modo === "retiro") return 0;
  if (subtotal >= config.despacho.umbralGratis) return 0;
  return config.despacho.costoPorRegion[entrega.region];
}

export function explicarDespacho(entrega: Entrega, subtotal: number, config: Configuracion): string {
  if (entrega.modo === "retiro") return "Retiro en sede: gratis.";
  if (subtotal >= config.despacho.umbralGratis)
    return `Despacho gratis: la compra llega a ${formatearCLP(config.despacho.umbralGratis)}.`;
  const falta = config.despacho.umbralGratis - subtotal;
  return `Despacho a ${NOMBRE_REGION[entrega.region]}. Te faltan ${formatearCLP(falta)} para que sea gratis.`;
}

/** Primer día en que se puede pedir un servicio (hoy + anticipación, límite inclusivo). */
export function fechaMinimaServicio(ahora: Instante, config: Configuracion): FechaISO {
  return sumarDias(fechaLocal(ahora, config.zonaHoraria), config.anticipacionServicioDias);
}

export function problemaFechaServicio(fecha: FechaISO, ahora: Instante, config: Configuracion): string | null {
  const minima = fechaMinimaServicio(ahora, config);
  if (fecha < minima)
    return `Los servicios se piden con ${config.anticipacionServicioDias} días de anticipación: la primera fecha posible es el ${formatearFecha(minima)}.`;
  return null;
}

/** Los servicios solo se prestan en comunas de la región, así que necesitan despacho a una de ellas. */
export function problemaLugarServicio(entrega: Entrega): string | null {
  if (entrega.modo === "despacho" && entrega.region === "ohiggins" && COMUNAS_REGION.includes(entrega.comuna)) return null;
  return `Los servicios se hacen solo en comunas de la Región de O'Higgins (${COMUNAS_REGION.join(", ")}). Elegí despacho a una de ellas.`;
}
