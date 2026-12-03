// Motor de comandos. Toda escritura del dominio pasa por aplicarComando:
//  1. Si el id ya existe: mismos datos → devuelve el mismo resultado sin otro efecto;
//     otros datos → rechazo sin escribir nada.
//  2. Valida actor, permisos, referencias, revisión esperada y reglas.
//  3. Si algo falla, devuelve el MISMO objeto de estado (nada cambió) y el motivo.
//  4. Si todo va bien, devuelve un estado nuevo con revisión +1, los eventos y el
//     comando guardado con su huella.
// Es una función pura: no toca localStorage. Guardar es trabajo de la capa de persistencia.
import { COMUNAS_REGION, NOMBRE_CATEGORIA, SEDES } from "./catalogo";
import { esEnteroPositivo, formatearCLP, formatearPct } from "./dinero";
import { partesLiquidables, revisionLiquidacion, sumarLineas } from "./liquidacion";
import { problemasOferta, type DatosOferta } from "./oferta";
import { problemasProveedor, type DatosProveedor } from "./proveedor";
import { esFechaValida, esPeriodoValido, formatearFecha, nombrePeriodo } from "./reloj";
import {
  comisionBpsPara,
  costoDespacho,
  faltante,
  precioVigente,
  problemaFechaServicio,
  problemaLugarServicio,
  stockDe,
  tipoParte,
  totalesDe,
} from "./reglas";
import type {
  Actor,
  Categoria,
  CambiosReasignacion,
  CodigoRechazo,
  Comando,
  ComandoAplicado,
  Entidades,
  Entrega,
  EstadoParte,
  EstadoV2,
  Evento,
  FechaISO,
  Linea,
  Oferta,
  Parte,
  Pedido,
  RegionDespacho,
  ResultadoComando,
} from "./tipos";
import { ESTADOS_CONSUMIDO, ESTADOS_RESERVADO, transicionValida } from "./transiciones";

// ---------- Datos de cada comando (los usa también la interfaz) ----------

export interface DatosCrearPedido {
  clienteId: string;
  lineas: { ofertaId: string; cantidad: number; fechaServicio: FechaISO | null }[];
  entrega: Entrega;
}

// ---------- Tipos internos ----------

type EventoNuevo = Omit<Evento, "id" | "comandoId" | "instante">;
interface Exito {
  entidades: Entidades;
  eventos: EventoNuevo[];
  creados: string[];
}
interface Rechazo {
  codigo: CodigoRechazo;
  mensaje: string;
}
type Salida = Exito | Rechazo;
type Manejador = (e: Entidades, cmd: Comando, actor: Actor) => Salida;

const rechazo = (codigo: CodigoRechazo, mensaje: string): Rechazo => ({ codigo, mensaje });
const esRechazo = (s: Salida): s is Rechazo => "codigo" in s;

// ---------- Huella e idempotencia ----------

function ordenado(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenado);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v as Record<string, unknown>)
        .sort()
        .map((k) => [k, ordenado((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

/** Huella de lo que pide el comando (sin el instante, que puede variar al reintentar). */
export function huellaDe(cmd: Comando): string {
  return JSON.stringify(
    ordenado({ tipo: cmd.tipo, entidad: cmd.entidad, actorId: cmd.actorId, revisionEsperada: cmd.revisionEsperada, datos: cmd.datos }),
  );
}

// ---------- Ayudas ----------

function clonar<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Siguiente número para ids con prefijo ("prop-3" → 4). */
function siguiente(ids: string[], prefijo: string): number {
  let max = 0;
  for (const id of ids) {
    if (!id.startsWith(prefijo)) continue;
    const n = Number(id.slice(prefijo.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return max + 1;
}

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function chequearRevision(nombre: string, actual: number, cmd: Comando): Rechazo | null {
  if (cmd.revisionEsperada === null) return rechazo("datos-invalidos", "Falta la revisión esperada de la operación.");
  if (cmd.revisionEsperada !== actual)
    return rechazo(
      "revision-desactualizada",
      `${nombre} cambió mientras la mirabas: tenías la revisión ${cmd.revisionEsperada} y ahora es la ${actual}. Revisá los datos actualizados y volvé a confirmar.`,
    );
  return null;
}

function esVentas(actor: Actor): boolean {
  return actor.rol === "ventas" || actor.rol === "admin";
}

function puedeOperarProveedor(actor: Actor, proveedorId: string): boolean {
  return actor.rol === "admin" || (actor.rol === "proveedor" && actor.proveedorId === proveedorId);
}

function nombreProveedor(e: Entidades, id: string): string {
  return e.proveedores.find((p) => p.id === id)?.nombre ?? id;
}

/** Lo pausado no se puede pedir ni usar como reemplazo. Lo ya pedido sigue su curso. */
const siPausada = (oferta: Oferta): Rechazo | null =>
  oferta.pausada ? rechazo("oferta-pausada", `${oferta.nombre}: el proveedor pausó esta oferta y por ahora no se puede pedir.`) : null;

function describirLineas(lineas: Linea[]): string {
  return lineas.map((l) => `${l.cantidad} × ${l.nombre}`).join(", ");
}

/** Frase de efecto sobre stock/cupo al reservar o devolver. */
function efectoRecursos(lineas: Linea[], verbo: "Reserva" | "Devuelve"): string {
  const productos = lineas.filter((l) => l.tipo === "producto");
  const servicios = lineas.filter((l) => l.tipo === "servicio");
  const trozos: string[] = [];
  if (productos.length) trozos.push(`${verbo} ${describirLineas(productos)} ${verbo === "Reserva" ? "del" : "al"} stock`);
  if (servicios.length)
    trozos.push(
      `${verbo === "Reserva" ? "toma" : "libera"} cupo de ${servicios
        .map((l) => `${l.cantidad} × ${l.nombre} (${formatearFecha(l.fechaServicio!)})`)
        .join(", ")}`,
    );
  return trozos.join("; ") + ".";
}

function validarEntrega(entrega: unknown): Entrega | Rechazo {
  const en = entrega as Partial<Entrega> | undefined;
  if (en?.modo === "retiro") {
    const sedeId = texto((en as { sedeId?: unknown }).sedeId);
    if (!SEDES.some((s) => s.id === sedeId)) return rechazo("datos-invalidos", "Elegí una de las dos sedes para retirar.");
    return { modo: "retiro", sedeId };
  }
  if (en?.modo === "despacho") {
    const d = en as { region?: unknown; comuna?: unknown; direccion?: unknown };
    const regiones: RegionDespacho[] = ["ohiggins", "metropolitana", "resto"];
    if (!regiones.includes(d.region as RegionDespacho)) return rechazo("datos-invalidos", "Elegí la región de despacho.");
    const comuna = texto(d.comuna);
    const direccion = texto(d.direccion);
    if (!comuna) return rechazo("datos-invalidos", "Falta la comuna de despacho.");
    if (!direccion) return rechazo("datos-invalidos", "Falta la dirección de despacho.");
    if (d.region === "ohiggins" && !COMUNAS_REGION.includes(comuna))
      return rechazo("comuna-fuera-de-region", `${comuna} no es una comuna de despacho de la Región de O'Higgins.`);
    return { modo: "despacho", region: d.region as RegionDespacho, comuna, direccion };
  }
  return rechazo("datos-invalidos", "Elegí retiro en sede o despacho.");
}

// ---------- Pedidos ----------

const crearPedido: Manejador = (e, cmd, actor) => {
  const d = cmd.datos as unknown as DatosCrearPedido;
  if (!(actor.rol === "admin" || (actor.rol === "cliente" && actor.clienteId === d.clienteId)))
    return rechazo("permiso", "Solo la clienta puede armar su propio pedido.");
  if (!e.clientes.some((c) => c.id === d.clienteId)) return rechazo("no-encontrado", "No existe esa clienta.");
  if (!Array.isArray(d.lineas) || d.lineas.length === 0) return rechazo("datos-invalidos", "El carrito está vacío.");

  const entrega = validarEntrega(d.entrega);
  if ("codigo" in entrega) return entrega;
  const config = e.configuracion;

  const pedidas: { ofertaId: string; cantidad: number; fechaServicio: FechaISO | null }[] = [];
  for (const l of d.lineas) {
    const oferta = e.ofertas.find((o) => o.id === l.ofertaId);
    if (!oferta) return rechazo("no-encontrado", `La oferta ${String(l.ofertaId)} no existe.`);
    const pausada = siPausada(oferta);
    if (pausada) return pausada;
    if (!esEnteroPositivo(l.cantidad)) return rechazo("datos-invalidos", `${oferta.nombre}: la cantidad tiene que ser un número entero mayor que cero.`);
    if (oferta.tipo === "servicio") {
      if (!esFechaValida(l.fechaServicio)) return rechazo("datos-invalidos", `${oferta.nombre}: elegí la fecha del servicio.`);
      const fecha = problemaFechaServicio(l.fechaServicio, cmd.instante, config);
      if (fecha) return rechazo("anticipacion", `${oferta.nombre}: ${fecha}`);
      const lugar = problemaLugarServicio(entrega);
      if (lugar) return rechazo("comuna-fuera-de-region", lugar);
      pedidas.push({ ofertaId: oferta.id, cantidad: l.cantidad, fechaServicio: l.fechaServicio });
    } else {
      pedidas.push({ ofertaId: oferta.id, cantidad: l.cantidad, fechaServicio: null });
    }
  }
  const falta = faltante(e, pedidas);
  if (falta) return rechazo(falta.codigo, falta.mensaje);

  const numero = siguiente(e.pedidos.map((p) => String(p.numero)), "");
  const pedidoId = `ped-${numero}`;
  const porProveedor = new Map<string, Linea[]>();
  pedidas.forEach((l, i) => {
    const oferta = e.ofertas.find((o) => o.id === l.ofertaId)!;
    const proveedor = e.proveedores.find((p) => p.id === oferta.proveedorId)!;
    const vigente = precioVigente(oferta);
    const linea: Linea = {
      id: `lin-${numero}-${i + 1}`,
      ofertaId: oferta.id,
      ofertaVersion: vigente.version,
      nombre: oferta.nombre,
      unidad: oferta.unidad,
      categoria: oferta.categoria,
      tipo: oferta.tipo,
      cantidad: l.cantidad,
      precioUnitario: vigente.precio,
      comisionBps: comisionBpsPara(oferta, proveedor, config),
      fechaServicio: l.fechaServicio,
    };
    porProveedor.set(proveedor.id, [...(porProveedor.get(proveedor.id) ?? []), linea]);
  });

  const partes: Parte[] = [...porProveedor.entries()].map(([proveedorId, lineas], i) => ({
    id: `par-${numero}-${i + 1}`,
    pedidoId,
    proveedorId,
    estado: "Pendiente",
    revision: 1,
    version: 1,
    lineas,
    asignadaEn: cmd.instante,
    confirmadaEn: null,
    rechazadaEn: null,
    motivoRechazo: null,
    cerradaEn: null,
    historial: [],
  }));
  const subtotal = partes.reduce((s, p) => s + totalesDe(p.lineas).bruto, 0);
  const pedido: Pedido = {
    id: pedidoId,
    numero,
    clienteId: d.clienteId,
    creado: cmd.instante,
    revision: 1,
    entrega,
    costoDespacho: costoDespacho(entrega, subtotal, config),
    pago: null,
    cancelacion: null,
  };
  e.pedidos.push(pedido);
  e.partes.push(...partes);

  const eventos: EventoNuevo[] = [
    {
      entidad: { entidad: "pedido", id: pedidoId },
      tipo: "PedidoCreado",
      estadoAnterior: null,
      estadoNuevo: "Enviado",
      efecto: `Pedido N.º ${numero}: ${partes.length} ${partes.length === 1 ? "parte" : "partes"}, ${formatearCLP(subtotal)} + despacho ${formatearCLP(pedido.costoDespacho)}.`,
      motivo: null,
    },
    ...partes.map(
      (p): EventoNuevo => ({
        entidad: { entidad: "parte", id: p.id },
        tipo: "ParteCreada",
        estadoAnterior: null,
        estadoNuevo: "Pendiente",
        efecto: `${nombreProveedor(e, p.proveedorId)}: ${describirLineas(p.lineas)} por ${formatearCLP(totalesDe(p.lineas).bruto)}.`,
        motivo: null,
        montos: { bruto: totalesDe(p.lineas).bruto, comision: totalesDe(p.lineas).comision },
      }),
    ),
  ];
  return { entidades: e, eventos, creados: [pedidoId, ...partes.map((p) => p.id)] };
};

function buscarPedido(e: Entidades, cmd: Comando): Pedido | Rechazo {
  const pedido = e.pedidos.find((p) => p.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "pedido" || !pedido) return rechazo("no-encontrado", "No existe ese pedido.");
  return pedido;
}

const marcarPagado: Manejador = (e, cmd, actor) => {
  if (!esVentas(actor)) return rechazo("permiso", "Los pagos los marca Ventas.");
  const pedido = buscarPedido(e, cmd);
  if ("codigo" in pedido) return pedido;
  const rev = chequearRevision(`El pedido N.º ${pedido.numero}`, pedido.revision, cmd);
  if (rev) return rev;
  if (pedido.cancelacion) return rechazo("transicion-invalida", "El pedido está cancelado: no se puede marcar como pagado.");
  if (pedido.pago) return rechazo("transicion-invalida", "El pedido ya estaba marcado como pagado.");
  pedido.pago = { instante: cmd.instante, actorId: actor.id };
  pedido.revision += 1;
  return {
    entidades: e,
    eventos: [
      { entidad: { entidad: "pedido", id: pedido.id }, tipo: "PagoMarcado", estadoAnterior: "Sin pagar", estadoNuevo: "Pagado", efecto: "Pago del cliente marcado a mano.", motivo: null },
    ],
    creados: [],
  };
};

const cancelarPedido: Manejador = (e, cmd, actor) => {
  const pedido = buscarPedido(e, cmd);
  if ("codigo" in pedido) return pedido;
  if (!(esVentas(actor) || (actor.rol === "cliente" && actor.clienteId === pedido.clienteId)))
    return rechazo("permiso", "Solo la clienta del pedido o Ventas pueden cancelarlo.");
  const rev = chequearRevision(`El pedido N.º ${pedido.numero}`, pedido.revision, cmd);
  if (rev) return rev;
  const motivo = texto(cmd.datos.motivo);
  if (!motivo) return rechazo("datos-invalidos", "Contanos por qué se cancela el pedido.");
  if (pedido.cancelacion) return rechazo("transicion-invalida", "El pedido ya estaba cancelado.");
  const partes = e.partes.filter((p) => p.pedidoId === pedido.id);
  const cerrada = partes.find((p) => ESTADOS_CONSUMIDO.includes(p.estado));
  if (cerrada) return rechazo("transicion-invalida", `No se puede cancelar: la parte ${cerrada.id} ya está ${cerrada.estado}.`);
  const reservadas = partes.filter((p) => ESTADOS_RESERVADO.includes(p.estado));
  pedido.cancelacion = { instante: cmd.instante, actorId: actor.id, motivo };
  pedido.revision += 1;
  const efecto = reservadas.length
    ? reservadas.map((p) => efectoRecursos(p.lineas, "Devuelve")).join(" ")
    : "No había stock ni cupo reservado.";
  return {
    entidades: e,
    eventos: [{ entidad: { entidad: "pedido", id: pedido.id }, tipo: "PedidoCancelado", estadoAnterior: null, estadoNuevo: "Cancelado", efecto, motivo }],
    creados: [],
  };
};

// ---------- Partes ----------

function moverParte(e: Entidades, cmd: Comando, actor: Actor, hacia: EstadoParte): Salida {
  const parte = e.partes.find((p) => p.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "parte" || !parte) return rechazo("no-encontrado", "No existe esa parte.");
  const rev = chequearRevision(`La parte ${parte.id}`, parte.revision, cmd);
  if (rev) return rev;
  const pedido = e.pedidos.find((p) => p.id === parte.pedidoId)!;
  if (pedido.cancelacion) return rechazo("transicion-invalida", `El pedido N.º ${pedido.numero} está cancelado.`);
  const t = transicionValida(parte.estado, hacia);
  if (!t) return rechazo("transicion-invalida", `Una parte ${parte.estado} no puede pasar a ${hacia}.`);
  if (!t.roles.includes(actor.rol)) return rechazo("permiso", `Tu rol no puede pasar una parte a ${hacia}.`);
  if (actor.rol === "proveedor" && actor.proveedorId !== parte.proveedorId)
    return rechazo("permiso", "Esta parte es de otro proveedor.");
  if (actor.rol === "cliente" && actor.clienteId !== pedido.clienteId) return rechazo("permiso", "Esta parte es de un pedido de otra clienta.");
  const tipo = tipoParte(parte);
  if (t.soloPara && t.soloPara !== tipo)
    return rechazo(
      "transicion-invalida",
      tipo === "servicio" ? "Las partes con servicios se marcan Realizadas, no Listas." : "Las partes de productos se marcan Listas, no Realizadas.",
    );

  let motivo: string | null = null;
  let efecto: string;
  const anterior = parte.estado;
  if (hacia === "Confirmada") {
    const falta = faltante(e, parte.lineas);
    if (falta) return rechazo(falta.codigo, `No se puede confirmar. ${falta.mensaje}`);
    parte.confirmadaEn = cmd.instante;
    efecto = efectoRecursos(parte.lineas, "Reserva");
  } else if (hacia === "Rechazada") {
    motivo = texto(cmd.datos.motivo);
    if (!motivo) return rechazo("datos-invalidos", "Contanos por qué rechazás la parte.");
    parte.rechazadaEn = cmd.instante;
    parte.motivoRechazo = motivo;
    efecto = anterior === "Confirmada" ? efectoRecursos(parte.lineas, "Devuelve") : "No había reservado stock ni cupo.";
  } else if (hacia === "Cancelada") {
    if (!e.partes.some((p) => p.pedidoId === pedido.id && p.id !== parte.id && p.estado !== "Cancelada"))
      return rechazo("transicion-invalida", "Es la única parte que queda en el pedido: para cancelarla, cancelá el pedido completo.");
    motivo = texto(cmd.datos.motivo);
    if (!motivo) return rechazo("datos-invalidos", "Contanos por qué cancelás la parte.");
    parte.motivoCancelacion = motivo;
    efecto = `Se descuentan ${formatearCLP(totalesDe(parte.lineas).bruto)} del total del pedido. No había reservado stock ni cupo.`;
  } else if (hacia === "Lista") {
    efecto = "Lista para retirar o despachar.";
  } else if (hacia === "Realizada") {
    parte.cerradaEn = cmd.instante;
    efecto = "Servicio hecho: entra en la liquidación del mes si el pedido está pagado.";
  } else {
    parte.cerradaEn = cmd.instante;
    efecto = "Entregada a la clienta: entra en la liquidación del mes si el pedido está pagado.";
  }
  parte.estado = hacia;
  parte.revision += 1;
  return {
    entidades: e,
    eventos: [{ entidad: { entidad: "parte", id: parte.id }, tipo: `Parte${hacia}`, estadoAnterior: anterior, estadoNuevo: hacia, efecto, motivo }],
    creados: [],
  };
}

const confirmarParte: Manejador = (e, cmd, a) => moverParte(e, cmd, a, "Confirmada");
const rechazarParte: Manejador = (e, cmd, a) => moverParte(e, cmd, a, "Rechazada");
const cancelarParte: Manejador = (e, cmd, a) => moverParte(e, cmd, a, "Cancelada");
const marcarLista: Manejador = (e, cmd, a) => moverParte(e, cmd, a, "Lista");
const marcarRealizada: Manejador = (e, cmd, a) => moverParte(e, cmd, a, "Realizada");
const marcarEntregada: Manejador = (e, cmd, a) => moverParte(e, cmd, a, "Entregada");

// ---------- Propuestas ----------

const proponerReasignacion: Manejador = (e, cmd, actor) => {
  if (!esVentas(actor)) return rechazo("permiso", "Las reasignaciones las propone Ventas.");
  const parte = e.partes.find((p) => p.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "parte" || !parte) return rechazo("no-encontrado", "No existe esa parte.");
  const rev = chequearRevision(`La parte ${parte.id}`, parte.revision, cmd);
  if (rev) return rev;
  if (parte.estado !== "Rechazada") return rechazo("transicion-invalida", "Solo se reasignan partes Rechazadas.");
  const pedido = e.pedidos.find((p) => p.id === parte.pedidoId)!;
  if (pedido.cancelacion) return rechazo("transicion-invalida", `El pedido N.º ${pedido.numero} está cancelado.`);
  if (e.propuestas.some((p) => p.registro.id === parte.id && p.estado === "Pendiente"))
    return rechazo("transicion-invalida", "Esta parte ya tiene una propuesta esperando respuesta de la clienta.");
  const motivo = texto(cmd.datos.motivo);
  if (!motivo) return rechazo("datos-invalidos", "Escribí el motivo de la reasignación.");

  const pedidos = (Array.isArray(cmd.datos.reemplazos) ? cmd.datos.reemplazos : []) as { lineaId: string; ofertaId: string }[];
  const reemplazos: CambiosReasignacion["reemplazos"] = [];
  const nuevas: Linea[] = [];
  let proveedorNuevoId: string | null = null;
  for (const linea of parte.lineas) {
    const r = pedidos.find((x) => x.lineaId === linea.id);
    if (!r) return rechazo("datos-invalidos", `Falta elegir el reemplazo de ${linea.nombre}.`);
    const oferta = e.ofertas.find((o) => o.id === r.ofertaId);
    if (!oferta) return rechazo("no-encontrado", `La oferta ${r.ofertaId} no existe.`);
    const pausada = siPausada(oferta);
    if (pausada) return pausada;
    if (oferta.categoria !== linea.categoria)
      return rechazo("datos-invalidos", `${oferta.nombre} no es de ${NOMBRE_CATEGORIA[linea.categoria]}: el reemplazo tiene que ser de la misma categoría.`);
    if (proveedorNuevoId && proveedorNuevoId !== oferta.proveedorId)
      return rechazo("datos-invalidos", "Todos los reemplazos de una parte tienen que ser del mismo proveedor.");
    proveedorNuevoId = oferta.proveedorId;
    const vigente = precioVigente(oferta);
    reemplazos.push({ lineaId: linea.id, ofertaId: oferta.id, ofertaVersion: vigente.version, precioUnitario: vigente.precio });
    nuevas.push({ ...linea, ofertaId: oferta.id, precioUnitario: vigente.precio });
  }
  if (pedidos.length !== parte.lineas.length) return rechazo("datos-invalidos", "Hay reemplazos para líneas que no son de esta parte.");
  if (proveedorNuevoId === parte.proveedorId)
    return rechazo("datos-invalidos", "Este proveedor rechazó la parte: el reemplazo tiene que ser de otro proveedor.");
  const falta = faltante(e, nuevas);
  if (falta) return rechazo(falta.codigo, falta.mensaje);

  const id = `prop-${siguiente(e.propuestas.map((p) => p.id), "prop-")}`;
  const totalAnterior = totalesDe(parte.lineas).bruto;
  const totalNuevo = totalesDe(nuevas).bruto;
  e.propuestas.push({
    id,
    tipo: "reasignacion",
    registro: { entidad: "parte", id: parte.id },
    revisionPartida: parte.revision,
    cambios: { tipo: "reasignacion", reemplazos, proveedorNuevoId: proveedorNuevoId!, totalAnterior, totalNuevo },
    motivo,
    creadorId: actor.id,
    creada: cmd.instante,
    estado: "Pendiente",
    decisorId: null,
    decidida: null,
    motivoDecision: null,
  });
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "propuesta", id },
        tipo: "PropuestaCreada",
        estadoAnterior: null,
        estadoNuevo: "Pendiente",
        efecto: `Reasignar ${parte.id} a ${nombreProveedor(e, proveedorNuevoId!)}: ${formatearCLP(totalAnterior)} → ${formatearCLP(totalNuevo)}. Espera la respuesta de la clienta.`,
        motivo,
      },
    ],
    creados: [id],
  };
};

const proponerAjuste: Manejador = (e, cmd, actor) => {
  if (!esVentas(actor)) return rechazo("permiso", "Los ajustes los proponen Ventas o Administración.");
  const liq = e.liquidaciones.find((l) => l.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "liquidacion" || !liq) return rechazo("no-encontrado", "No existe esa liquidación.");
  const rev = chequearRevision(`La liquidación N.º ${liq.numero}`, revisionLiquidacion(e, liq.id), cmd);
  if (rev) return rev;
  const monto = cmd.datos.monto;
  if (typeof monto !== "number" || !Number.isInteger(monto) || monto === 0)
    return rechazo("datos-invalidos", "El ajuste tiene que ser un monto entero distinto de cero (negativo si se pagó de más).");
  const motivo = texto(cmd.datos.motivo);
  if (!motivo) return rechazo("datos-invalidos", "Escribí el motivo del ajuste.");
  const id = `prop-${siguiente(e.propuestas.map((p) => p.id), "prop-")}`;
  e.propuestas.push({
    id,
    tipo: "ajuste",
    registro: { entidad: "liquidacion", id: liq.id },
    revisionPartida: revisionLiquidacion(e, liq.id),
    cambios: { tipo: "ajuste", monto },
    motivo,
    creadorId: actor.id,
    creada: cmd.instante,
    estado: "Pendiente",
    decisorId: null,
    decidida: null,
    motivoDecision: null,
  });
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "propuesta", id },
        tipo: "PropuestaCreada",
        estadoAnterior: null,
        estadoNuevo: "Pendiente",
        efecto: `Ajuste de ${formatearCLP(monto)} a la liquidación N.º ${liq.numero}. Lo tiene que autorizar otra persona.`,
        motivo,
      },
    ],
    creados: [id],
  };
};

const decidirPropuesta: Manejador = (e, cmd, actor) => {
  const prop = e.propuestas.find((p) => p.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "propuesta" || !prop) return rechazo("no-encontrado", "No existe esa propuesta.");
  if (prop.estado !== "Pendiente") return rechazo("transicion-invalida", `Esta propuesta ya fue ${prop.estado.toLowerCase()}.`);
  if (prop.creadorId === actor.id) return rechazo("mismo-actor", "Quien crea una propuesta no puede decidirla: la tiene que revisar otra persona.");
  const decision = cmd.datos.decision;
  if (decision !== "Aceptada" && decision !== "Rechazada") return rechazo("datos-invalidos", "Elegí aceptar o rechazar.");
  const motivoDecision = texto(cmd.datos.motivo) || null;

  const eventos: EventoNuevo[] = [];
  const creados: string[] = [];
  if (prop.cambios.tipo === "reasignacion") {
    const parte = e.partes.find((p) => p.id === prop.registro.id)!;
    const pedido = e.pedidos.find((p) => p.id === parte.pedidoId)!;
    if (!(actor.rol === "cliente" && actor.clienteId === pedido.clienteId))
      return rechazo("permiso", "La reasignación la acepta o la rechaza la clienta del pedido.");
    if (parte.revision !== prop.revisionPartida)
      return rechazo(
        "revision-desactualizada",
        `La parte cambió desde que se hizo la propuesta (revisión ${prop.revisionPartida} → ${parte.revision}). Pedile a Ventas una propuesta nueva.`,
      );
    if (pedido.cancelacion) return rechazo("transicion-invalida", `El pedido N.º ${pedido.numero} está cancelado.`);
    if (decision === "Aceptada") {
      const cambios = prop.cambios;
      const proveedor = e.proveedores.find((p) => p.id === cambios.proveedorNuevoId)!;
      parte.historial.push({
        version: parte.version,
        proveedorId: parte.proveedorId,
        estado: parte.estado,
        lineas: parte.lineas,
        asignadaEn: parte.asignadaEn,
        confirmadaEn: parte.confirmadaEn,
        rechazadaEn: parte.rechazadaEn,
        motivoRechazo: parte.motivoRechazo,
        hasta: cmd.instante,
        motivo: prop.motivo,
        propuestaId: prop.id,
      });
      const anteriorProveedor = parte.proveedorId;
      parte.lineas = parte.lineas.map((l) => {
        const r = cambios.reemplazos.find((x) => x.lineaId === l.id)!;
        const oferta = e.ofertas.find((o) => o.id === r.ofertaId)!;
        return {
          ...l,
          ofertaId: oferta.id,
          ofertaVersion: r.ofertaVersion,
          nombre: oferta.nombre,
          unidad: oferta.unidad,
          tipo: oferta.tipo,
          precioUnitario: r.precioUnitario,
          comisionBps: comisionBpsPara(oferta, proveedor, e.configuracion),
        };
      });
      parte.proveedorId = proveedor.id;
      parte.version += 1;
      parte.revision += 1;
      parte.estado = "Pendiente";
      parte.asignadaEn = cmd.instante;
      parte.confirmadaEn = null;
      parte.rechazadaEn = null;
      parte.motivoRechazo = null;
      eventos.push({
        entidad: { entidad: "parte", id: parte.id },
        tipo: "ParteReasignada",
        estadoAnterior: "Rechazada",
        estadoNuevo: "Pendiente",
        efecto: `Versión ${parte.version}: pasa de ${nombreProveedor(e, anteriorProveedor)} a ${proveedor.nombre}, ${formatearCLP(cambios.totalAnterior)} → ${formatearCLP(cambios.totalNuevo)}. La versión anterior queda en el historial.`,
        motivo: prop.motivo,
        montos: { bruto: totalesDe(parte.lineas).bruto, comision: totalesDe(parte.lineas).comision },
      });
    }
  } else {
    if (actor.rol !== "admin") return rechazo("permiso", "Los ajustes los autoriza Administración.");
    const liq = e.liquidaciones.find((l) => l.id === prop.registro.id)!;
    const actual = revisionLiquidacion(e, liq.id);
    if (actual !== prop.revisionPartida)
      return rechazo(
        "revision-desactualizada",
        `La liquidación N.º ${liq.numero} recibió otro ajuste desde que se hizo esta propuesta (revisión ${prop.revisionPartida} → ${actual}).`,
      );
    if (decision === "Aceptada") {
      const id = `aj-${siguiente(e.ajustes.map((a) => a.id), "aj-")}`;
      e.ajustes.push({
        id,
        liquidacionId: liq.id,
        propuestaId: prop.id,
        monto: prop.cambios.monto,
        motivo: prop.motivo,
        instante: cmd.instante,
        autorizadoPor: actor.id,
      });
      creados.push(id);
      eventos.push({
        entidad: { entidad: "liquidacion", id: liq.id },
        tipo: "AjusteAplicado",
        estadoAnterior: null,
        estadoNuevo: null,
        efecto: `Ajuste ${id} de ${formatearCLP(prop.cambios.monto)} vinculado a la liquidación N.º ${liq.numero}. La liquidación original no se modifica.`,
        motivo: prop.motivo,
      });
    }
  }
  prop.estado = decision;
  prop.decisorId = actor.id;
  prop.decidida = cmd.instante;
  prop.motivoDecision = motivoDecision;
  eventos.unshift({
    entidad: { entidad: "propuesta", id: prop.id },
    tipo: decision === "Aceptada" ? "PropuestaAceptada" : "PropuestaRechazada",
    estadoAnterior: "Pendiente",
    estadoNuevo: decision,
    efecto: decision === "Aceptada" ? "Propuesta aceptada." : "Propuesta rechazada: no cambia nada.",
    motivo: motivoDecision,
  });
  return { entidades: e, eventos, creados };
};

// ---------- Ofertas y configuración ----------

function buscarOferta(e: Entidades, cmd: Comando, actor: Actor) {
  const oferta = e.ofertas.find((o) => o.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "oferta" || !oferta) return rechazo("no-encontrado", "No existe esa oferta.");
  if (!puedeOperarProveedor(actor, oferta.proveedorId)) return rechazo("permiso", "Solo el proveedor de la oferta o Administración pueden cambiarla.");
  const rev = chequearRevision(`La oferta ${oferta.nombre}`, oferta.revision, cmd);
  if (rev) return rev;
  return oferta;
}

const cambiarPrecioOferta: Manejador = (e, cmd, actor) => {
  const oferta = buscarOferta(e, cmd, actor);
  if ("codigo" in oferta) return oferta;
  const precio = cmd.datos.precio;
  if (!esEnteroPositivo(precio)) return rechazo("datos-invalidos", "El precio tiene que ser un monto entero mayor que cero.");
  const vigente = precioVigente(oferta);
  if (precio === vigente.precio) return rechazo("datos-invalidos", "Es el mismo precio que ya tiene la oferta.");
  oferta.versiones.push({ version: vigente.version + 1, precio, desde: cmd.instante, actorId: actor.id });
  oferta.revision += 1;
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "oferta", id: oferta.id },
        tipo: "PrecioCambiado",
        estadoAnterior: `v${vigente.version} ${formatearCLP(vigente.precio)}`,
        estadoNuevo: `v${vigente.version + 1} ${formatearCLP(precio)}`,
        efecto: `${oferta.nombre}: nueva versión de precio. Las líneas ya aceptadas conservan el precio con el que se aceptaron.`,
        motivo: texto(cmd.datos.motivo) || null,
      },
    ],
    creados: [],
  };
};

const ingresarStock: Manejador = (e, cmd, actor) => {
  const oferta = buscarOferta(e, cmd, actor);
  if ("codigo" in oferta) return oferta;
  if (oferta.tipo !== "producto") return rechazo("datos-invalidos", "Los servicios no tienen stock: tienen cupo semanal.");
  const cantidad = cmd.datos.cantidad;
  if (typeof cantidad !== "number" || !Number.isInteger(cantidad) || cantidad === 0)
    return rechazo("datos-invalidos", "La cantidad tiene que ser un número entero distinto de cero (negativo para descontar).");
  const motivo = texto(cmd.datos.motivo);
  if (!motivo) return rechazo("datos-invalidos", "Escribí el motivo del movimiento de stock.");
  const { disponible } = stockDe(e, oferta.id);
  if (disponible + cantidad < 0) return rechazo("sin-stock", `No podés descontar ${-cantidad}: hay ${disponible} disponibles.`);
  const id = `ing-${siguiente(e.ingresosStock.map((i) => i.id), "ing-")}`;
  e.ingresosStock.push({ id, ofertaId: oferta.id, cantidad, instante: cmd.instante, actorId: actor.id, motivo });
  oferta.revision += 1;
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "oferta", id: oferta.id },
        tipo: "StockIngresado",
        estadoAnterior: `${disponible} disponibles`,
        estadoNuevo: `${disponible + cantidad} disponibles`,
        efecto: `${oferta.nombre}: ${cantidad > 0 ? "+" : ""}${cantidad} al stock.`,
        motivo,
      },
    ],
    creados: [id],
  };
};

const cambiarCupoSemanal: Manejador = (e, cmd, actor) => {
  const oferta = buscarOferta(e, cmd, actor);
  if ("codigo" in oferta) return oferta;
  if (oferta.tipo !== "servicio") return rechazo("datos-invalidos", "Los productos no tienen cupo: tienen stock.");
  const cupo = cmd.datos.cupo;
  if (typeof cupo !== "number" || !Number.isInteger(cupo) || cupo < 0) return rechazo("datos-invalidos", "El cupo tiene que ser un número entero, cero o mayor.");
  const anterior = oferta.cupoSemanal;
  if (cupo === anterior) return rechazo("datos-invalidos", "Es el mismo cupo que ya tiene la oferta.");
  oferta.cupoSemanal = cupo;
  oferta.revision += 1;
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "oferta", id: oferta.id },
        tipo: "CupoCambiado",
        estadoAnterior: `${anterior} por semana`,
        estadoNuevo: `${cupo} por semana`,
        efecto: `${oferta.nombre}: cupo semanal actualizado.`,
        motivo: null,
      },
    ],
    creados: [],
  };
};

const crearOferta: Manejador = (e, cmd, actor) => {
  const proveedor = e.proveedores.find((p) => p.id === cmd.datos.proveedorId);
  if (!proveedor) return rechazo("no-encontrado", "No existe ese proveedor.");
  if (!puedeOperarProveedor(actor, proveedor.id)) return rechazo("permiso", "Solo el mismo proveedor o Administración pueden agregar sus ofertas.");
  const d: DatosOferta = {
    proveedorId: proveedor.id,
    nombre: texto(cmd.datos.nombre),
    categoria: cmd.datos.categoria as Categoria,
    unidad: texto(cmd.datos.unidad),
    plazoDias: cmd.datos.plazoDias as number,
    precio: cmd.datos.precio as number,
    disponible: cmd.datos.disponible as number,
    bajoConsumoAgua: cmd.datos.bajoConsumoAgua === true,
  };
  const problemas = problemasOferta(d);
  if (problemas.length) return rechazo("datos-invalidos", problemas.join(" "));
  const id = `of-${siguiente(e.ofertas.map((o) => o.id), "of-")}`;
  const servicio = d.categoria === "servicio";
  e.ofertas.push({
    id,
    proveedorId: d.proveedorId,
    nombre: d.nombre,
    unidad: d.unidad,
    categoria: d.categoria,
    tipo: servicio ? "servicio" : "producto",
    plazoDias: d.plazoDias,
    cupoSemanal: servicio ? d.disponible : null,
    bajoConsumoAgua: d.bajoConsumoAgua,
    pausada: false,
    revision: 1,
    versiones: [{ version: 1, precio: d.precio, desde: cmd.instante, actorId: actor.id }],
  });
  const creados = [id];
  if (!servicio && d.disponible > 0) {
    const ingreso = `ing-${siguiente(e.ingresosStock.map((i) => i.id), "ing-")}`;
    e.ingresosStock.push({ id: ingreso, ofertaId: id, cantidad: d.disponible, instante: cmd.instante, actorId: actor.id, motivo: "Stock inicial" });
    creados.push(ingreso);
  }
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "oferta", id },
        tipo: "OfertaCreada",
        estadoAnterior: null,
        estadoNuevo: "Activa",
        efecto: `${proveedor.nombre}: ${d.nombre} (${d.unidad}) a ${formatearCLP(d.precio)}, ${servicio ? `cupo ${d.disponible} por semana` : `stock ${d.disponible}`}.`,
        motivo: null,
      },
    ],
    creados,
  };
};

const cambiarPausaOferta: Manejador = (e, cmd, actor) => {
  const oferta = buscarOferta(e, cmd, actor);
  if ("codigo" in oferta) return oferta;
  const pausada = cmd.datos.pausada;
  if (typeof pausada !== "boolean") return rechazo("datos-invalidos", "Elegí pausar o reactivar.");
  if (pausada === oferta.pausada) return rechazo("datos-invalidos", `La oferta ya está ${pausada ? "pausada" : "activa"}.`);
  oferta.pausada = pausada;
  oferta.revision += 1;
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "oferta", id: oferta.id },
        tipo: pausada ? "OfertaPausada" : "OfertaReactivada",
        estadoAnterior: pausada ? "Activa" : "Pausada",
        estadoNuevo: pausada ? "Pausada" : "Activa",
        efecto: pausada
          ? `${oferta.nombre}: sale del catálogo. Los pedidos ya hechos no cambian.`
          : `${oferta.nombre}: vuelve al catálogo.`,
        motivo: null,
      },
    ],
    creados: [],
  };
};

const cambiarComision: Manejador = (e, cmd, actor) => {
  if (actor.rol !== "admin") return rechazo("permiso", "Las comisiones las cambia Administración.");
  const config = e.configuracion;
  const rev = chequearRevision("La configuración de comisiones", config.revision, cmd);
  if (rev) return rev;
  const categoria = cmd.datos.categoria as Categoria;
  if (!(categoria in config.comisionesBps)) return rechazo("datos-invalidos", "Elegí una categoría.");
  const bps = cmd.datos.bps;
  if (typeof bps !== "number" || !Number.isInteger(bps) || bps < 0 || bps > 10000)
    return rechazo("datos-invalidos", "La comisión tiene que estar entre 0% y 100%.");
  const anterior = config.comisionesBps[categoria];
  if (anterior === bps) return rechazo("datos-invalidos", "Es el mismo porcentaje que ya tiene la categoría.");
  config.comisionesBps[categoria] = bps;
  config.revision += 1;
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "configuracion", id: "configuracion" },
        tipo: "ComisionCambiada",
        estadoAnterior: formatearPct(anterior),
        estadoNuevo: formatearPct(bps),
        efecto: `${NOMBRE_CATEGORIA[categoria]}: ${formatearPct(anterior)} → ${formatearPct(bps)}. Rige para pedidos nuevos; las líneas ya confirmadas conservan su comisión.`,
        motivo: null,
      },
    ],
    creados: [],
  };
};

// ---------- Proveedores ----------

const leerProveedor = (d: Record<string, unknown>): DatosProveedor => ({
  nombre: texto(d.nombre),
  rut: texto(d.rut),
  rubro: d.rubro as Categoria,
  email: texto(d.email),
  comuna: texto(d.comuna),
});

const crearProveedor: Manejador = (e, cmd, actor) => {
  if (actor.rol !== "admin") return rechazo("permiso", "Los proveedores los agrega Administración.");
  const d = leerProveedor(cmd.datos);
  const problemas = problemasProveedor(d, e.proveedores);
  if (problemas.length) return rechazo("datos-invalidos", problemas.join(" "));
  const id = `prov-${siguiente(e.proveedores.map((p) => p.id), "prov-")}`;
  e.proveedores.push({ id, esPropio: false, ...d, revision: 1 });
  // Su persona de prueba, para poder entrar con ese proveedor desde el inicio.
  e.actores.push({ id: `act-${id}`, nombre: d.nombre, rol: "proveedor", proveedorId: id });
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "proveedor", id },
        tipo: "ProveedorCreado",
        estadoAnterior: null,
        estadoNuevo: null,
        efecto: `${d.nombre}, RUT ${d.rut}, ${NOMBRE_CATEGORIA[d.rubro]}, ${d.comuna}.`,
        motivo: null,
      },
    ],
    creados: [id],
  };
};

const editarProveedor: Manejador = (e, cmd, actor) => {
  if (actor.rol !== "admin") return rechazo("permiso", "Los proveedores los edita Administración.");
  const proveedor = e.proveedores.find((p) => p.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "proveedor" || !proveedor) return rechazo("no-encontrado", "No existe ese proveedor.");
  const rev = chequearRevision(proveedor.nombre, proveedor.revision, cmd);
  if (rev) return rev;
  const d = leerProveedor(cmd.datos);
  const problemas = problemasProveedor(d, e.proveedores.filter((p) => p !== proveedor));
  if (problemas.length) return rechazo("datos-invalidos", problemas.join(" "));
  const describir = (x: DatosProveedor) => [
    `Nombre: ${x.nombre}`,
    `RUT: ${x.rut}`,
    `Rubro: ${NOMBRE_CATEGORIA[x.rubro]}`,
    `Correo: ${x.email}`,
    `Comuna: ${x.comuna}`,
  ];
  const antes = describir(proveedor);
  const despues = describir(d);
  const cambio = (_: string, i: number) => antes[i] !== despues[i];
  if (!despues.some(cambio)) return rechazo("datos-invalidos", "No cambiaste ningún dato.");
  Object.assign(proveedor, d);
  proveedor.revision += 1;
  for (const a of e.actores) if (a.proveedorId === proveedor.id) a.nombre = d.nombre;
  return {
    entidades: e,
    eventos: [
      {
        entidad: { entidad: "proveedor", id: proveedor.id },
        tipo: "ProveedorEditado",
        estadoAnterior: antes.filter(cambio).join(" · "),
        estadoNuevo: despues.filter(cambio).join(" · "),
        efecto: `${d.nombre}: datos actualizados. Los precios y comisiones ya aceptados no cambian.`,
        motivo: null,
      },
    ],
    creados: [],
  };
};

// ---------- Liquidaciones ----------

const confirmarLiquidacion: Manejador = (e, cmd, actor) => {
  if (actor.rol !== "admin") return rechazo("permiso", "Las liquidaciones las confirma Administración.");
  const proveedor = e.proveedores.find((p) => p.id === cmd.entidad.id);
  if (cmd.entidad.entidad !== "proveedor" || !proveedor) return rechazo("no-encontrado", "No existe ese proveedor.");
  if (proveedor.esPropio) return rechazo("datos-invalidos", "Lo propio del vivero no genera liquidación.");
  const periodo = cmd.datos.periodo;
  if (!esPeriodoValido(periodo)) return rechazo("datos-invalidos", "Elegí el mes a liquidar.");
  const lineas = partesLiquidables(e, proveedor.id, periodo);
  if (lineas.length === 0)
    return rechazo(
      "datos-invalidos",
      `${proveedor.nombre} no tiene partes Entregadas o Realizadas de pedidos pagados en ${nombrePeriodo(periodo)} sin liquidar.`,
    );
  // La persona confirma lo que vio en pantalla: si la lista cambió, se revisa de nuevo.
  const vistas = Array.isArray(cmd.datos.partes) ? (cmd.datos.partes as string[]) : [];
  const actuales = lineas.map((l) => l.parteId);
  if (vistas.length !== actuales.length || vistas.some((id, i) => id !== actuales[i]))
    return rechazo(
      "revision-desactualizada",
      `La liquidación cambió mientras la mirabas: vos viste partes: ${vistas.length}; ahora entran: ${actuales.length}. Revisala de nuevo.`,
    );
  const totales = sumarLineas(lineas);
  const numero = siguiente(e.liquidaciones.map((l) => String(l.numero)), "");
  const id = `liq-${numero}`;
  e.liquidaciones.push({ id, numero, proveedorId: proveedor.id, periodo, confirmada: cmd.instante, actorId: actor.id, lineas, ...totales });
  const eventos: EventoNuevo[] = [
    {
      entidad: { entidad: "liquidacion", id },
      tipo: "LiquidacionConfirmada",
      estadoAnterior: null,
      estadoNuevo: "Cerrada",
      efecto: `${proveedor.nombre}, ${nombrePeriodo(periodo)}: ${lineas.length} ${lineas.length === 1 ? "parte" : "partes"}, bruto ${formatearCLP(totales.bruto)} − comisión ${formatearCLP(totales.comision)} = neto ${formatearCLP(totales.neto)}.`,
      motivo: null,
      montos: { bruto: totales.bruto, comision: totales.comision },
    },
  ];
  for (const l of lineas) {
    const parte = e.partes.find((p) => p.id === l.parteId)!;
    eventos.push({
      entidad: { entidad: "parte", id: parte.id },
      tipo: "ParteLiquidada",
      estadoAnterior: parte.estado,
      estadoNuevo: "Liquidada",
      efecto: `Entra en la liquidación N.º ${numero}. Ya no se edita.`,
      motivo: null,
    });
    parte.estado = "Liquidada";
    parte.revision += 1;
  }
  return { entidades: e, eventos, creados: [id] };
};

// ---------- Despachador ----------

const MANEJADORES: Record<Comando["tipo"], Manejador> = {
  crearPedido,
  confirmarParte,
  rechazarParte,
  marcarLista,
  marcarRealizada,
  marcarEntregada,
  marcarPagado,
  cancelarPedido,
  cancelarParte,
  proponerReasignacion,
  proponerAjuste,
  decidirPropuesta,
  cambiarPrecioOferta,
  ingresarStock,
  cambiarCupoSemanal,
  crearOferta,
  cambiarPausaOferta,
  cambiarComision,
  crearProveedor,
  editarProveedor,
  confirmarLiquidacion,
};

export interface Aplicacion {
  /** Si el comando se rechazó o era un reintento, es el mismo objeto que entró. */
  estado: EstadoV2;
  resultado: ResultadoComando;
  /** true si el id ya estaba aplicado con los mismos datos (no hubo un segundo efecto). */
  repetido: boolean;
}

export function aplicarComando(estado: EstadoV2, cmd: Comando): Aplicacion {
  const huella = huellaDe(cmd);
  const previo = estado.comandos.find((c) => c.id === cmd.id);
  if (previo) {
    if (previo.huella === huella) return { estado, resultado: previo.resultado, repetido: true };
    return {
      estado,
      resultado: {
        ok: false,
        codigo: "id-repetido-otros-datos",
        mensaje: `La operación ${cmd.id} ya se registró con otros datos.`,
      },
      repetido: false,
    };
  }
  const actor = estado.entidades.actores.find((a) => a.id === cmd.actorId);
  const manejador = MANEJADORES[cmd.tipo];
  if (!actor) return { estado, resultado: { ok: false, codigo: "permiso", mensaje: "No se reconoce quién hace la operación." }, repetido: false };
  if (!manejador) return { estado, resultado: { ok: false, codigo: "datos-invalidos", mensaje: "Operación desconocida." }, repetido: false };

  const salida = manejador(clonar(estado.entidades), cmd, actor);
  if (esRechazo(salida)) return { estado, resultado: { ok: false, codigo: salida.codigo, mensaje: salida.mensaje }, repetido: false };

  const revision = estado.revision + 1;
  const base = estado.eventos.length;
  const eventos: Evento[] = salida.eventos.map((ev, i) => ({ ...ev, id: `ev-${base + i + 1}`, comandoId: cmd.id, instante: cmd.instante }));
  const resultado: ResultadoComando = { ok: true, revision, eventos: eventos.map((ev) => ev.id), creados: salida.creados };
  const aplicado: ComandoAplicado = { ...clonar(cmd), huella, resultado };
  return {
    estado: {
      schemaVersion: 2,
      revision,
      entidades: salida.entidades,
      eventos: [...estado.eventos, ...eventos],
      comandos: [...estado.comandos, aplicado],
    },
    resultado,
    repetido: false,
  };
}
