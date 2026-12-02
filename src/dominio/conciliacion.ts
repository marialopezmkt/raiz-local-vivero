// Conciliación: se recalculan los totales por un camino independiente y se comparan.
// Si algo no coincide se informa la diferencia tal cual (nunca se tapa con cero).
import { csvLiquidacion, sumarLineas } from "./liquidacion";
import { filasPedidos, resumenVentas, TODOS_LOS_ESTADOS, type FiltroVentas } from "./metricas";
import { totalesDe } from "./reglas";
import type { Entidades, EstadoV2, Liquidacion } from "./tipos";

export interface Chequeo {
  nombre: string;
  esperado: number | string;
  obtenido: number | string;
  coincide: boolean;
}

const chequeo = (nombre: string, esperado: number | string, obtenido: number | string): Chequeo => ({
  nombre,
  esperado,
  obtenido,
  coincide: esperado === obtenido,
});

/** Panel (resumen) contra la suma de las filas del listado de pedidos, con el mismo filtro. */
export function conciliarPanel(e: Entidades, filtro: FiltroVentas): Chequeo[] {
  const panel = resumenVentas(e, filtro);
  const filas = filasPedidos(e, filtro);
  const suma = (f: (x: (typeof filas)[number]) => number) => filas.reduce((s, x) => s + f(x), 0);
  return [
    chequeo("Venta total", panel.ventaTotal, suma((x) => x.venta)),
    chequeo("Comisión ganada", panel.comision, suma((x) => x.comision)),
    ...TODOS_LOS_ESTADOS.map((estado) => chequeo(`Partes ${estado}`, panel.partesPorEstado[estado], suma((x) => x.partesPorEstado[estado]))),
  ];
}

/** Liquidación cerrada contra sus líneas, contra las partes congeladas y contra su CSV. */
export function conciliarLiquidacion(e: Entidades, liq: Liquidacion): Chequeo[] {
  const lineas = sumarLineas(liq.lineas);
  const desdePartes = liq.lineas.reduce(
    (s, l) => {
      const parte = e.partes.find((p) => p.id === l.parteId);
      if (!parte) return s;
      const t = totalesDe(parte.lineas);
      return { bruto: s.bruto + t.bruto, comision: s.comision + t.comision, neto: s.neto + t.neto };
    },
    { bruto: 0, comision: 0, neto: 0 },
  );
  const filaTotal = csvLiquidacion(e, liq)
    .split("\n")
    .find((f) => f.startsWith("Total;"))
    ?.split(";");
  const csv = { bruto: Number(filaTotal?.[3]), comision: Number(filaTotal?.[4]), neto: Number(filaTotal?.[5]) };
  return [
    chequeo("Bruto: ficha vs. suma de líneas", liq.bruto, lineas.bruto),
    chequeo("Comisión: ficha vs. suma de líneas", liq.comision, lineas.comision),
    chequeo("Neto: ficha vs. suma de líneas", liq.neto, lineas.neto),
    chequeo("Bruto: ficha vs. partes liquidadas", liq.bruto, desdePartes.bruto),
    chequeo("Neto: ficha vs. partes liquidadas", liq.neto, desdePartes.neto),
    chequeo("Bruto: ficha vs. CSV", liq.bruto, csv.bruto),
    chequeo("Comisión: ficha vs. CSV", liq.comision, csv.comision),
    chequeo("Neto: ficha vs. CSV", liq.neto, csv.neto),
    ...liq.lineas.map((l) => {
      const parte = e.partes.find((p) => p.id === l.parteId);
      return chequeo(`Parte ${l.parteId} sigue Liquidada`, "Liquidada", parte?.estado ?? "no existe");
    }),
  ];
}

export interface Reconstruccion {
  parteId: string;
  /** La parte viene de la semilla y no tiene eventos propios: no se puede reconstruir. */
  sinEventos: boolean;
  estadoFicha: string;
  estadoEventos: string | null;
  brutoFicha: number;
  brutoEventos: number | null;
  coincide: boolean;
}

/**
 * Reconstruye cada parte de un pedido desde sus eventos (último estado y últimos montos
 * fijados) y lo compara con la ficha. Las partes que vienen de la semilla no tienen
 * eventos: se informan como tales, no como coincidencia. Si una cambió después, sus
 * eventos dan el estado pero no el monto (brutoEventos null): se compara solo el estado.
 */
export function reconstruirPedido(estado: EstadoV2, pedidoId: string): Reconstruccion[] {
  return estado.entidades.partes
    .filter((p) => p.pedidoId === pedidoId)
    .map((parte) => {
      const eventos = estado.eventos.filter((ev) => ev.entidad.entidad === "parte" && ev.entidad.id === parte.id);
      const brutoFicha = totalesDe(parte.lineas).bruto;
      if (eventos.length === 0)
        return { parteId: parte.id, sinEventos: true, estadoFicha: parte.estado, estadoEventos: null, brutoFicha, brutoEventos: null, coincide: false };
      const ultimoEstado = [...eventos].reverse().find((ev) => ev.estadoNuevo !== null)?.estadoNuevo ?? null;
      const ultimosMontos = [...eventos].reverse().find((ev) => ev.montos)?.montos ?? null;
      const brutoEventos = ultimosMontos?.bruto ?? null;
      return {
        parteId: parte.id,
        sinEventos: false,
        estadoFicha: parte.estado,
        estadoEventos: ultimoEstado,
        brutoFicha,
        brutoEventos,
        coincide: ultimoEstado === parte.estado && (brutoEventos === null || brutoEventos === brutoFicha),
      };
    });
}
