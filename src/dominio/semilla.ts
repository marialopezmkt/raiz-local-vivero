// Semilla: datos sintéticos con los que arranca la app la primera vez.
//
// Cómo se prepara (lo explica también el README):
//  1. Se arman 50 pedidos de los últimos ~6 meses pasando por el MISMO motor de
//     comandos que usa la app, así todo queda coherente (partes, stock, cupos,
//     correlativos, historial). Las fechas son relativas al momento en que se abre la
//     app por primera vez, para que el gráfico de 6 meses siempre tenga datos.
//  2. El stock se fija para que lo disponible coincida con el catálogo del encargo,
//     salvo el quillay, que queda con 2 unidades para ver el límite.
//  3. Se aplican los 5 comandos del alcance reforzado (2 propuestas de reasignación,
//     una decisión de la clienta, 1 cierre y 1 propuesta de ajuste) y se registra 1
//     comando rechazado sin evento de dominio.
//  4. Del registro de comandos se conservan solo esos 6, con sus eventos: explican los
//     antecedentes del estado inicial y no se vuelven a ejecutar al cargar.
import { ACTORES, CLIENTES, COMUNAS_REGION, CONFIGURACION_INICIAL, INICIO_CATALOGO, OFERTAS, PROVEEDORES, STOCK_INICIAL } from "./catalogo";
import { aplicarComando, huellaDe } from "./comandos";
import { partesLiquidables } from "./liquidacion";
import { fechaLocal, periodoDe, sumarDias, sumarMeses } from "./reloj";
import { stockDe, tipoParte } from "./reglas";
import type { Comando, ComandoAplicado, Entrega, EstadoV2, Instante, Parte, Periodo, TipoComando } from "./tipos";

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** Stock disponible al abrir la demo: el del catálogo, con el quillay en 2. */
export const STOCK_DISPONIBLE_SEMILLA: Record<string, number> = { ...STOCK_INICIAL, "of-quillay": 2 };

const PLANTILLAS: { ofertaId: string; cantidad: number }[][] = [
  [
    { ofertaId: "of-lavanda", cantidad: 10 },
    { ofertaId: "of-quillay", cantidad: 2 },
    { ofertaId: "of-instalacion-riego", cantidad: 1 },
  ],
  [
    { ofertaId: "of-salvia", cantidad: 6 },
    { ofertaId: "of-graminea", cantidad: 8 },
    { ofertaId: "of-sustrato", cantidad: 4 },
  ],
  [
    { ofertaId: "of-agave", cantidad: 2 },
    { ofertaId: "of-hidrogel", cantidad: 1 },
  ],
  [
    { ofertaId: "of-pack", cantidad: 1 },
    { ofertaId: "of-kit-riego", cantidad: 1 },
  ],
  [
    { ofertaId: "of-romerillo", cantidad: 6 },
    { ofertaId: "of-cerco", cantidad: 10 },
  ],
  [
    { ofertaId: "of-lavanda", cantidad: 4 },
    { ofertaId: "of-camino", cantidad: 12 },
  ],
  [
    { ofertaId: "of-asesoria", cantidad: 1 },
    { ofertaId: "of-graminea", cantidad: 5 },
  ],
  [
    { ofertaId: "of-quillay", cantidad: 1 },
    { ofertaId: "of-romerillo", cantidad: 4 },
    { ofertaId: "of-sustrato", cantidad: 2 },
  ],
];

/** Pedidos con una plantilla fija para los casos especiales. */
const PLANTILLA_FIJA: Record<number, number> = { 18: 4, 40: 0, 42: 1, 44: 2, 47: 7 };

/** Partes que el proveedor rechaza: índice de pedido → proveedor y motivo. */
const RECHAZOS: Record<number, { proveedorId: string; motivo: string }> = {
  18: { proveedorId: "prov-nativas", motivo: "El romerillo de 3 litros está recién trasplantado; no lo podemos mandar todavía." },
  40: { proveedorId: "prov-nativas", motivo: "No quedan quillayes de 10 litros en buen estado." },
  42: { proveedorId: "prov-suculentas", motivo: "La gramínea ornamental se terminó esta semana." },
  44: { proveedorId: "prov-sustratos", motivo: "El hidrogel llega recién el mes que viene." },
  47: { proveedorId: "prov-nativas", motivo: "Esa semana no tenemos camión para despachar." },
};

const SIN_PAGAR = new Set([12, 30]);
const CANCELADO_SIN_CONFIRMAR = 33;
const CANCELADO_CONFIRMADO = 45;
/** Pedido N.º 50: la clienta cancela una parte que el proveedor todavía no confirmó. */
const PARTE_CANCELADA = { pedido: 49, proveedorId: "prov-sustratos", motivo: "Conseguí el sustrato con una vecina." };

function mas(instante: Instante, ms: number): Instante {
  return new Date(new Date(instante).getTime() + ms).toISOString();
}

function inicioDelMesSiguiente(periodo: Periodo): Instante {
  return `${sumarMeses(periodo, 1)}-02T15:00:00.000Z`;
}

function entregaPara(i: number, conServicios: boolean): Entrega {
  if (conServicios) return { modo: "despacho", region: "ohiggins", comuna: COMUNAS_REGION[i % COMUNAS_REGION.length], direccion: `Parcela ${10 + i}, camino interior` };
  switch (i % 4) {
    case 0:
      return { modo: "retiro", sedeId: "sede-costa" };
    case 1:
      return { modo: "despacho", region: "metropolitana", comuna: "Ñuñoa", direccion: `Los Aromos ${100 + i}` };
    case 2:
      return { modo: "retiro", sedeId: "sede-secano" };
    default:
      return { modo: "despacho", region: "resto", comuna: "Valdivia", direccion: `Pasaje Los Coihues ${i}` };
  }
}

function estadoVacio(): EstadoV2 {
  return {
    schemaVersion: 2,
    revision: 1,
    entidades: {
      actores: structuredClone(ACTORES),
      proveedores: structuredClone(PROVEEDORES),
      ofertas: structuredClone(OFERTAS),
      // Stock holgado mientras se arma la historia; al final se ajusta al catálogo.
      ingresosStock: OFERTAS.filter((o) => o.tipo === "producto").map((o, k) => ({
        id: `ing-${k + 1}`,
        ofertaId: o.id,
        cantidad: 1000,
        instante: INICIO_CATALOGO,
        actorId: "act-admin",
        motivo: "Stock de la temporada",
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

/** Crea la semilla completa para el momento `ahora` (determinística para un mismo instante). */
export function crearSemilla(ahora: Instante): EstadoV2 {
  let s = estadoVacio();
  const zona = s.entidades.configuracion.zonaHoraria;
  let n = 0;

  const aplicar = (tipo: TipoComando, entidad: Comando["entidad"], actorId: string, datos: Record<string, unknown>, revisionEsperada: number | null, instante: Instante, id?: string) => {
    n += 1;
    const cmd: Comando = { id: id ?? `sem-${n}`, tipo, entidad, actorId, instante, revisionEsperada, datos };
    const r = aplicarComando(s, cmd);
    if (!r.resultado.ok) throw new Error(`Semilla inconsistente en ${tipo} (${entidad.id}): ${r.resultado.mensaje}`);
    s = r.estado;
    return r.resultado;
  };
  const parte = (id: string): Parte => s.entidades.partes.find((p) => p.id === id)!;
  const partesDe = (pedidoId: string) => s.entidades.partes.filter((p) => p.pedidoId === pedidoId);
  const pedido = (id: string) => s.entidades.pedidos.find((p) => p.id === id)!;
  const mover = (tipo: TipoComando, parteId: string, instante: Instante, actorId?: string, datos: Record<string, unknown> = {}) =>
    aplicar(tipo, { entidad: "parte", id: parteId }, actorId ?? `act-${parte(parteId).proveedorId}`, datos, parte(parteId).revision, instante);

  // 1. Historia de 50 pedidos.
  for (let i = 0; i < 50; i++) {
    const creado = mas(ahora, -(175 - 3.5 * i) * DIA);
    const plantilla = PLANTILLAS[PLANTILLA_FIJA[i] ?? i % PLANTILLAS.length];
    const fechaServicio = sumarDias(fechaLocal(creado, zona), i >= 40 ? 30 : 12);
    const lineas = plantilla.map((l) => ({
      ...l,
      fechaServicio: OFERTAS.find((o) => o.id === l.ofertaId)!.tipo === "servicio" ? fechaServicio : null,
    }));
    // Los últimos 10 (los casos que recorre el README) son de los cinco primeros clientes; el resto se reparte entre los 18.
    const cliente = CLIENTES[i % (i < 40 ? CLIENTES.length : 5)];
    const res = aplicar(
      "crearPedido",
      { entidad: "pedido", id: "nuevo" },
      `act-${cliente.id}`,
      { clienteId: cliente.id, lineas, entrega: entregaPara(i, lineas.some((l) => l.fechaServicio)) },
      null,
      creado,
    );
    const pedidoId = res.ok ? res.creados[0] : "";

    if (i === CANCELADO_SIN_CONFIRMAR) {
      aplicar("cancelarPedido", { entidad: "pedido", id: pedidoId }, `act-${cliente.id}`, { motivo: "Cambié la fecha de la mudanza; lo pido más adelante." }, pedido(pedidoId).revision, mas(creado, DIA));
      continue;
    }

    // Respuestas de los proveedores.
    partesDe(pedidoId).forEach((p, k) => {
      const cuando = mas(creado, (1 + ((i * 7 + k * 5) % 30)) * HORA);
      const rechazo = RECHAZOS[i];
      if (rechazo && rechazo.proveedorId === p.proveedorId) mover("rechazarParte", p.id, cuando, undefined, { motivo: rechazo.motivo });
      else if (i < 47) mover("confirmarParte", p.id, cuando);
    });
    if (i === PARTE_CANCELADA.pedido) {
      const p = partesDe(pedidoId).find((x) => x.proveedorId === PARTE_CANCELADA.proveedorId)!;
      mover("cancelarParte", p.id, mas(creado, 5 * HORA), `act-${cliente.id}`, { motivo: PARTE_CANCELADA.motivo });
    }
    if (i >= 47) continue;

    // Pedido 18: reasignación aceptada en el pasado (queda en el historial de la parte).
    if (i === 18) {
      const rechazada = partesDe(pedidoId).find((p) => p.estado === "Rechazada")!;
      const prop = aplicar(
        "proponerReasignacion",
        { entidad: "parte", id: rechazada.id },
        "act-ventas",
        { reemplazos: [{ lineaId: rechazada.lineas[0].id, ofertaId: "of-graminea" }], motivo: "El productor de nativas no puede entregar el romerillo." },
        rechazada.revision,
        mas(creado, DIA),
      );
      const propId = prop.ok ? prop.creados[0] : "";
      aplicar("decidirPropuesta", { entidad: "propuesta", id: propId }, `act-${cliente.id}`, { decision: "Aceptada", motivo: "Me sirve la gramínea." }, null, mas(creado, DIA + 3 * HORA));
      mover("confirmarParte", rechazada.id, mas(creado, DIA + 8 * HORA));
    }

    if (i === CANCELADO_CONFIRMADO) {
      aplicar("cancelarPedido", { entidad: "pedido", id: pedidoId }, "act-ventas", { motivo: "La clienta no pudo coordinar la recepción." }, pedido(pedidoId).revision, mas(creado, 2 * DIA));
      continue;
    }

    const pagado = i < 40 ? !SIN_PAGAR.has(i) : i % 2 === 0;
    if (pagado) aplicar("marcarPagado", { entidad: "pedido", id: pedidoId }, "act-ventas", {}, pedido(pedidoId).revision, mas(creado, DIA + 4 * HORA));

    for (const p of partesDe(pedidoId).filter((x) => x.estado === "Confirmada")) {
      if (i < 40) {
        if (tipoParte(p) === "servicio") mover("marcarRealizada", p.id, `${fechaServicio}T20:00:00.000Z`);
        else {
          mover("marcarLista", p.id, mas(creado, 2 * DIA));
          mover("marcarEntregada", p.id, mas(creado, 3 * DIA), "act-ventas");
        }
      } else if (i % 4 === 0 && tipoParte(p) === "producto") {
        mover("marcarLista", p.id, mas(creado, 2 * DIA));
      }
    }
  }

  // 2. Dos liquidaciones cerradas en meses anteriores.
  const mes = periodoDe(ahora, zona);
  const liquidar = (proveedorId: string, periodo: Periodo, instante: Instante, id?: string) =>
    aplicar(
      "confirmarLiquidacion",
      { entidad: "proveedor", id: proveedorId },
      "act-admin",
      { periodo, partes: partesLiquidables(s.entidades, proveedorId, periodo).map((l) => l.parteId) },
      null,
      instante,
      id,
    );
  liquidar("prov-nativas", sumarMeses(mes, -4), inicioDelMesSiguiente(sumarMeses(mes, -4)));
  liquidar("prov-riego", sumarMeses(mes, -3), inicioDelMesSiguiente(sumarMeses(mes, -3)));

  // 3. Stock: lo disponible queda igual al catálogo (quillay en 2).
  s = {
    ...s,
    entidades: {
      ...s.entidades,
      ingresosStock: s.entidades.ingresosStock.map((ing) => {
        const { reservado, consumido } = stockDe(s.entidades, ing.ofertaId);
        return { ...ing, cantidad: STOCK_DISPONIBLE_SEMILLA[ing.ofertaId] + reservado + consumido };
      }),
    },
  };

  // 4. Comandos del alcance reforzado (son los últimos, con revisiones consecutivas).
  const rechazadaA = s.entidades.partes.find((p) => p.pedidoId === "ped-41" && p.estado === "Rechazada")!;
  const rechazadaB = s.entidades.partes.find((p) => p.pedidoId === "ped-43" && p.estado === "Rechazada")!;
  aplicar(
    "proponerReasignacion",
    { entidad: "parte", id: rechazadaA.id },
    "act-ventas",
    { reemplazos: [{ lineaId: rechazadaA.lineas[0].id, ofertaId: "of-agave" }], motivo: "El productor de nativas rechazó el quillay; el agave también es de bajo riego." },
    rechazadaA.revision,
    mas(ahora, -26 * HORA),
    "cmd-semilla-1",
  );
  const propB = aplicar(
    "proponerReasignacion",
    { entidad: "parte", id: rechazadaB.id },
    "act-ventas",
    { reemplazos: [{ lineaId: rechazadaB.lineas[0].id, ofertaId: "of-romerillo" }], motivo: "No hay gramínea; el romerillo cumple la misma función en el borde." },
    rechazadaB.revision,
    mas(ahora, -25 * HORA),
    "cmd-semilla-2",
  );
  const clienteB = pedido(rechazadaB.pedidoId).clienteId;
  aplicar(
    "decidirPropuesta",
    { entidad: "propuesta", id: propB.ok ? propB.creados[0] : "" },
    `act-${clienteB}`,
    { decision: "Rechazada", motivo: "Prefiero esperar la gramínea." },
    null,
    mas(ahora, -20 * HORA),
    "cmd-semilla-3",
  );
  const cierre = liquidar("prov-cercos", sumarMeses(mes, -2), mas(ahora, -6 * HORA), "cmd-semilla-4");
  aplicar(
    "proponerAjuste",
    { entidad: "liquidacion", id: cierre.ok ? cierre.creados[0] : "" },
    "act-admin",
    { monto: -18000, motivo: "Se cobró 1 metro de cerco que no se llegó a instalar." },
    1,
    mas(ahora, -5 * HORA),
    "cmd-semilla-5",
  );

  // 5. Un comando rechazado: no genera evento ni cambia la revisión.
  const rechazado: Comando = {
    id: "cmd-semilla-6",
    tipo: "crearPedido",
    entidad: { entidad: "pedido", id: "nuevo" },
    actorId: "act-cli-ines",
    instante: mas(ahora, -2 * HORA),
    revisionEsperada: null,
    datos: { clienteId: "cli-ines", lineas: [{ ofertaId: "of-quillay", cantidad: 3, fechaServicio: null }], entrega: { modo: "retiro", sedeId: "sede-costa" } },
  };
  const intento = aplicarComando(s, rechazado);
  if (intento.resultado.ok) throw new Error("Semilla inconsistente: el comando rechazado se aplicó.");
  const registroRechazado: ComandoAplicado = { ...rechazado, huella: huellaDe(rechazado), resultado: intento.resultado };

  // 6. Del registro quedan solo los 6 comandos del alcance reforzado y sus eventos (renumerados).
  const aplicados = s.comandos.slice(-5);
  const ids = new Set(aplicados.map((c) => c.id));
  const eventos = s.eventos.filter((ev) => ids.has(ev.comandoId));
  const nuevoId = new Map(eventos.map((ev, k) => [ev.id, `ev-${k + 1}`]));
  return {
    schemaVersion: 2,
    revision: s.revision,
    entidades: s.entidades,
    eventos: eventos.map((ev) => ({ ...ev, id: nuevoId.get(ev.id)! })),
    comandos: [
      ...aplicados.map((c) =>
        c.resultado.ok ? { ...c, resultado: { ...c.resultado, eventos: c.resultado.eventos.map((id) => nuevoId.get(id)!) } } : c,
      ),
      registroRechazado,
    ],
  };
}
