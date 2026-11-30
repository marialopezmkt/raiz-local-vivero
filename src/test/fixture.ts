// Fixture aislada para las pruebas del motor: el catálogo del encargo con su stock
// inicial y ningún pedido. No es la semilla de la app.
import { ACTORES, CLIENTES, CONFIGURACION_INICIAL, INICIO_CATALOGO, OFERTAS, PROVEEDORES, STOCK_INICIAL } from "@/dominio/catalogo";
import { aplicarComando } from "@/dominio/comandos";
import type { Comando, EntidadRef, EstadoV2, TipoComando } from "@/dominio/tipos";

/** Lunes 30/11/2026, 12:00 en Santiago (UTC−3). */
export const AHORA = "2026-11-30T15:00:00.000Z";

export function estadoBase(stock: Partial<Record<string, number>> = {}): EstadoV2 {
  const iniciales = { ...STOCK_INICIAL, ...stock } as Record<string, number>;
  return {
    schemaVersion: 2,
    revision: 1,
    entidades: {
      actores: structuredClone(ACTORES),
      proveedores: structuredClone(PROVEEDORES),
      ofertas: structuredClone(OFERTAS),
      ingresosStock: Object.entries(iniciales).map(([ofertaId, cantidad], i) => ({
        id: `ing-${i + 1}`,
        ofertaId,
        cantidad,
        instante: INICIO_CATALOGO,
        actorId: "act-admin",
        motivo: "Stock inicial",
      })),
      clientes: structuredClone(CLIENTES),
      pedidos: [],
      partes: [],
      propuestas: [],
      liquidaciones: [],
      ajustes: [],
      configuracion: structuredClone(CONFIGURACION_INICIAL),
    },
    eventos: [],
    comandos: [],
  };
}

let contador = 0;

export function cmd(
  tipo: TipoComando,
  entidad: EntidadRef,
  actorId: string,
  datos: Record<string, unknown>,
  revisionEsperada: number | null,
  instante = AHORA,
): Comando {
  contador += 1;
  return { id: `cmd-test-${contador}`, tipo, entidad, actorId, instante, revisionEsperada, datos };
}

/** Aplica y exige éxito; devuelve el estado nuevo. */
export function ok(estado: EstadoV2, c: Comando): EstadoV2 {
  const r = aplicarComando(estado, c);
  if (!r.resultado.ok) throw new Error(`Se esperaba éxito en ${c.tipo}: ${r.resultado.mensaje}`);
  return r.estado;
}

export const DESPACHO_PICHILEMU = { modo: "despacho", region: "ohiggins", comuna: "Pichilemu", direccion: "Los Pinos 45" } as const;

export function pedir(
  estado: EstadoV2,
  lineas: { ofertaId: string; cantidad: number; fechaServicio?: string }[],
  entrega: Record<string, unknown> = DESPACHO_PICHILEMU,
  instante = AHORA,
) {
  return aplicarComando(
    estado,
    cmd(
      "crearPedido",
      { entidad: "pedido", id: "nuevo" },
      "act-cli-carla",
      { clienteId: "cli-carla", lineas: lineas.map((l) => ({ fechaServicio: null, ...l })), entrega },
      null,
      instante,
    ),
  );
}

export function parteDe(estado: EstadoV2, proveedorId: string, pedidoNumero?: number) {
  const pedidoId = pedidoNumero ? `ped-${pedidoNumero}` : estado.entidades.pedidos.at(-1)!.id;
  return estado.entidades.partes.find((p) => p.pedidoId === pedidoId && p.proveedorId === proveedorId)!;
}

/** Mueve una parte con el actor de su proveedor (o el indicado). */
export function mover(
  estado: EstadoV2,
  tipo: TipoComando,
  parteId: string,
  datos: Record<string, unknown> = {},
  actorId?: string,
  instante = AHORA,
) {
  const parte = estado.entidades.partes.find((p) => p.id === parteId)!;
  return aplicarComando(
    estado,
    cmd(tipo, { entidad: "parte", id: parteId }, actorId ?? `act-${parte.proveedorId}`, datos, parte.revision, instante),
  );
}
