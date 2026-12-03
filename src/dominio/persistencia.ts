// Persistencia en localStorage, en UNA clave propia de esta app.
//
// Reglas:
//  - Se guarda una instantánea versionada (schemaVersion 2): revisión, entidades,
//    eventos y comandos aplicados.
//  - Primero se guarda y recién después se muestra el éxito. Si escribir falla, el
//    estado anterior, el borrador y el id de la operación quedan como estaban para
//    reintentar (el reintento con el mismo id tiene un solo efecto).
//  - Una copia desconocida, truncada, con ids duplicados, referencias inexistentes o
//    RUT inválidos se rechaza entera: no hay restauración parcial ni se vuelve a cargar
//    la semilla sola. Restaurar solo toca la clave de esta app.
//  - No hay exclusión entre computadoras: es una demo de un solo navegador.
import { aplicarComando, type Aplicacion } from "./comandos";
import { completarOfertas } from "./oferta";
import { completarProveedores, problemasProveedor } from "./proveedor";
import { rutValido } from "./rut";
import type { Comando, Entidades, EstadoV1, EstadoV2, Oferta, Proveedor } from "./tipos";

/**
 * Clave de localStorage de la app. Cambiarla (por ejemplo a "raiz-local-vivero-2")
 * hace que la app arranque de cero con la semilla, sin borrar los datos viejos.
 */
export const CLAVE_APP = "raiz-local-vivero";

// ---------- Adaptador ----------

export interface Adaptador {
  leer(clave: string): string | null;
  /** Lanza un error si no puede escribir. */
  escribir(clave: string, valor: string): void;
}

/**
 * Adaptador de localStorage con una herramienta de prueba: hacer fallar el próximo guardado.
 * Si el navegador bloquea localStorage, con solo nombrarlo lanza un error: se pide recién al leer o escribir.
 */
export interface AdaptadorLocal extends Adaptador {
  simularFalloProximo(activo: boolean): void;
  falloSimuladoActivo(): boolean;
}

export function crearAdaptadorLocal(almacen: () => Storage = () => window.localStorage): AdaptadorLocal {
  let fallarProximo = false;
  return {
    leer: (clave) => almacen().getItem(clave),
    escribir(clave, valor) {
      if (fallarProximo) {
        fallarProximo = false;
        throw new Error("Fallo simulado del guardado (herramienta de prueba).");
      }
      almacen().setItem(clave, valor);
    },
    simularFalloProximo(activo) {
      fallarProximo = activo;
    },
    falloSimuladoActivo: () => fallarProximo,
  };
}

/** Adaptador en memoria para pruebas. */
export function crearAdaptadorMemoria(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  let fallos = 0;
  return {
    datos,
    escrituras: 0,
    /** Las próximas `n` escrituras fallan. */
    fallar(n = 1) {
      fallos = n;
    },
    leer: (clave: string) => datos.get(clave) ?? null,
    escribir(clave: string, valor: string) {
      if (fallos > 0) {
        fallos -= 1;
        throw new Error("Fallo de escritura de prueba.");
      }
      this.escrituras += 1;
      datos.set(clave, valor);
    },
  };
}

function mensajeError(err: unknown): string {
  const detalle = (err instanceof Error ? err.message : String(err)).replace(/\.$/, "");
  return `No se pudo guardar en este navegador (${detalle}). No se perdió nada: tus datos y lo que escribiste siguen acá. Probá de nuevo.`;
}

export function guardar(adaptador: Adaptador, estado: EstadoV2): { ok: true } | { ok: false; error: string } {
  try {
    adaptador.escribir(CLAVE_APP, JSON.stringify(estado));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mensajeError(err) };
  }
}

// ---------- Validación ----------

const COLECCIONES: (keyof Omit<Entidades, "configuracion">)[] = [
  "actores",
  "proveedores",
  "ofertas",
  "ingresosStock",
  "clientes",
  "pedidos",
  "partes",
  "propuestas",
  "liquidaciones",
  "ajustes",
];

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const esEntero = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Revisa forma, ids únicos, referencias y RUT de las entidades. Devuelve la lista de problemas (vacía = válida). */
export function problemasEntidades(entidades: unknown): string[] {
  if (!esObjeto(entidades)) return ["Faltan las entidades."];
  const p: string[] = [];
  for (const c of COLECCIONES) {
    const lista = entidades[c];
    if (!Array.isArray(lista)) {
      p.push(`Falta la lista «${c}».`);
      continue;
    }
    const vistos = new Set<string>();
    for (const item of lista) {
      if (!esObjeto(item) || typeof item.id !== "string") {
        p.push(`Hay un registro sin id en «${c}».`);
        continue;
      }
      if (vistos.has(item.id)) p.push(`Id duplicado en «${c}»: ${item.id}.`);
      vistos.add(item.id);
    }
  }
  const config = entidades.configuracion;
  if (!esObjeto(config) || !esObjeto(config.comisionesBps) || !esObjeto(config.despacho) || typeof config.zonaHoraria !== "string")
    p.push("La configuración está incompleta.");
  if (p.length) return p;

  const e = entidades as unknown as Entidades;
  const ids = (lista: { id: string }[]) => new Set(lista.map((x) => x.id));
  const actores = ids(e.actores);
  const proveedores = ids(e.proveedores);
  const ofertas = ids(e.ofertas);
  const clientes = ids(e.clientes);
  const pedidos = ids(e.pedidos);
  const partes = ids(e.partes);
  const propuestas = ids(e.propuestas);
  const liquidaciones = ids(e.liquidaciones);
  const ref = (existe: Set<string>, id: unknown, donde: string) => {
    if (typeof id !== "string" || !existe.has(id)) p.push(`${donde} apunta a «${String(id)}», que no existe.`);
  };

  for (const a of e.actores) {
    if (a.proveedorId !== undefined) ref(proveedores, a.proveedorId, `El actor ${a.id}`);
    if (a.clienteId !== undefined) ref(clientes, a.clienteId, `El actor ${a.id}`);
  }
  for (const x of e.proveedores) if (!rutValido(x.rut)) p.push(`El proveedor ${x.id} tiene un RUT inválido: «${String(x.rut)}».`);
  e.proveedores.forEach((x, i) => {
    if (!rutValido(x.rut)) return;
    if (!esEntero(x.revision)) p.push(`El proveedor ${x.id} no tiene revisión.`);
    for (const problema of problemasProveedor(x, e.proveedores.slice(0, i))) p.push(`El proveedor ${x.id}: ${problema}`);
  });
  for (const x of e.clientes) if (!rutValido(x.rut)) p.push(`El cliente ${x.id} tiene un RUT inválido: «${String(x.rut)}».`);
  for (const o of e.ofertas) {
    ref(proveedores, o.proveedorId, `La oferta ${o.id}`);
    if (!Array.isArray(o.versiones) || o.versiones.length === 0 || !o.versiones.every((v) => esEntero(v.precio) && v.precio > 0))
      p.push(`La oferta ${o.id} no tiene precios válidos.`);
    if (!esEntero(o.revision)) p.push(`La oferta ${o.id} no tiene revisión.`);
    if (typeof o.pausada !== "boolean" || typeof o.bajoConsumoAgua !== "boolean") p.push(`La oferta ${o.id} está incompleta.`);
  }
  for (const i of e.ingresosStock) {
    ref(ofertas, i.ofertaId, `El ingreso de stock ${i.id}`);
    if (!esEntero(i.cantidad)) p.push(`El ingreso de stock ${i.id} no tiene una cantidad entera.`);
  }
  for (const pe of e.pedidos) {
    ref(clientes, pe.clienteId, `El pedido ${pe.id}`);
    if (!esEntero(pe.numero) || !esEntero(pe.costoDespacho) || !esEntero(pe.revision) || !esObjeto(pe.entrega))
      p.push(`El pedido ${pe.id} está incompleto.`);
  }
  for (const pa of e.partes) {
    ref(pedidos, pa.pedidoId, `La parte ${pa.id}`);
    ref(proveedores, pa.proveedorId, `La parte ${pa.id}`);
    if (!Array.isArray(pa.lineas) || pa.lineas.length === 0 || !Array.isArray(pa.historial) || !esEntero(pa.revision)) {
      p.push(`La parte ${pa.id} está incompleta.`);
      continue;
    }
    for (const l of pa.lineas) {
      ref(ofertas, l.ofertaId, `Una línea de la parte ${pa.id}`);
      if (!esEntero(l.cantidad) || l.cantidad <= 0 || !esEntero(l.precioUnitario) || !esEntero(l.comisionBps))
        p.push(`Una línea de la parte ${pa.id} tiene cantidades o montos inválidos.`);
    }
    for (const h of pa.historial) ref(proveedores, h.proveedorId, `El historial de la parte ${pa.id}`);
  }
  for (const pr of e.propuestas) {
    if (!esObjeto(pr.registro) || !esObjeto(pr.cambios)) {
      p.push(`La propuesta ${pr.id} está incompleta.`);
      continue;
    }
    ref(pr.registro.entidad === "parte" ? partes : liquidaciones, pr.registro.id, `La propuesta ${pr.id}`);
    ref(actores, pr.creadorId, `La propuesta ${pr.id}`);
    if (pr.decisorId !== null) ref(actores, pr.decisorId, `La propuesta ${pr.id}`);
  }
  for (const l of e.liquidaciones) {
    ref(proveedores, l.proveedorId, `La liquidación ${l.id}`);
    if (!Array.isArray(l.lineas)) p.push(`La liquidación ${l.id} está incompleta.`);
    else for (const x of l.lineas) ref(partes, x.parteId, `La liquidación ${l.id}`);
  }
  for (const a of e.ajustes) {
    ref(liquidaciones, a.liquidacionId, `El ajuste ${a.id}`);
    ref(propuestas, a.propuestaId, `El ajuste ${a.id}`);
  }
  return p;
}

export function problemasV2(dato: unknown): string[] {
  if (!esObjeto(dato)) return ["El contenido no es un objeto."];
  if (dato.schemaVersion !== 2) return [`Formato desconocido (schemaVersion ${String(dato.schemaVersion)}).`];
  if (!esEntero(dato.revision) || dato.revision < 1) return ["Falta la revisión."];
  if (!Array.isArray(dato.eventos) || !Array.isArray(dato.comandos)) return ["Faltan los eventos o los comandos."];
  const p = problemasEntidades(dato.entidades);
  if (p.length) return p;
  const e = dato.entidades as Entidades;
  const actores = new Set(e.actores.map((a) => a.id));
  const comandos = new Set<string>();
  for (const c of dato.comandos as unknown[]) {
    if (!esObjeto(c) || typeof c.id !== "string" || typeof c.huella !== "string" || !esObjeto(c.resultado)) {
      p.push("Hay un comando incompleto.");
      continue;
    }
    if (comandos.has(c.id)) p.push(`Id de comando duplicado: ${c.id}.`);
    comandos.add(c.id);
    if (!actores.has(c.actorId as string)) p.push(`El comando ${c.id} apunta a un actor que no existe.`);
    const r = c.resultado as { ok?: boolean; revision?: unknown };
    if (r.ok && (!esEntero(r.revision) || r.revision > (dato.revision as number)))
      p.push(`El comando ${c.id} tiene una revisión posterior a la del estado.`);
  }
  const eventos = new Set<string>();
  for (const ev of dato.eventos as unknown[]) {
    if (!esObjeto(ev) || typeof ev.id !== "string") {
      p.push("Hay un evento incompleto.");
      continue;
    }
    if (eventos.has(ev.id)) p.push(`Id de evento duplicado: ${ev.id}.`);
    eventos.add(ev.id);
    if (!comandos.has(ev.comandoId as string)) p.push(`El evento ${ev.id} apunta al comando «${String(ev.comandoId)}», que no existe.`);
  }
  return p;
}

// ---------- Migración ----------

/** v1 → v2: agrega revisión 1, eventos y comandos vacíos. Ids y cantidades quedan iguales. */
export function migrarV1aV2(v1: EstadoV1): EstadoV2 {
  return { schemaVersion: 2, revision: 1, entidades: v1.entidades, eventos: [], comandos: [] };
}

export type Interpretacion = { ok: true; estado: EstadoV2; migrado: boolean } | { ok: false; problemas: string[] };

/** Lee un texto (localStorage o archivo de respaldo) y lo acepta solo si está completo y es coherente. */
export function interpretar(texto: string): Interpretacion {
  let dato: unknown;
  try {
    dato = JSON.parse(texto);
  } catch {
    return { ok: false, problemas: ["El contenido está truncado o no es JSON válido."] };
  }
  if (esObjeto(dato) && esObjeto(dato.entidades)) {
    const e = dato.entidades;
    if (Array.isArray(e.proveedores)) e.proveedores = completarProveedores(e.proveedores as Proveedor[]);
    if (Array.isArray(e.ofertas)) e.ofertas = completarOfertas(e.ofertas as Oferta[]);
  }
  if (esObjeto(dato) && dato.schemaVersion === 1) {
    const previos = problemasEntidades(dato.entidades);
    if (previos.length) return { ok: false, problemas: previos };
    const migrado = migrarV1aV2(dato as unknown as EstadoV1);
    const despues = problemasV2(migrado);
    if (despues.length) return { ok: false, problemas: despues };
    return { ok: true, estado: migrado, migrado: true };
  }
  const problemas = problemasV2(dato);
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, estado: dato as EstadoV2, migrado: false };
}

// ---------- Carga, ejecución y restauración ----------

export type Carga =
  | { tipo: "semilla"; estado: EstadoV2; error: string | null }
  | { tipo: "guardado"; estado: EstadoV2; migrado: boolean; error: string | null }
  | { tipo: "danado"; problemas: string[] };

/**
 * Al abrir la app: si la clave no existe, carga la semilla y la guarda. Si existe y es
 * válida, la usa (migrando v1 si hace falta, y guardando la versión migrada recién
 * después de validarla). Si existe y está dañada, NO la pisa ni recarga la semilla.
 * Si el navegador no deja leer, muestra la semilla sin guardarla y avisa.
 */
export function cargar(adaptador: Adaptador, semilla: () => EstadoV2): Carga {
  let texto: string | null;
  try {
    texto = adaptador.leer(CLAVE_APP);
  } catch (err) {
    return { tipo: "semilla", estado: semilla(), error: mensajeError(err) };
  }
  if (texto === null) {
    const estado = semilla();
    const g = guardar(adaptador, estado);
    return { tipo: "semilla", estado, error: g.ok ? null : g.error };
  }
  const r = interpretar(texto);
  if (!r.ok) return { tipo: "danado", problemas: r.problemas };
  if (r.migrado) {
    const g = guardar(adaptador, r.estado);
    return { tipo: "guardado", estado: r.estado, migrado: true, error: g.ok ? null : g.error };
  }
  return { tipo: "guardado", estado: r.estado, migrado: false, error: null };
}

/** Lo último guardado, si es válido (por si otra pestaña escribió después). */
export function leerGuardado(adaptador: Adaptador): EstadoV2 | null {
  const texto = adaptador.leer(CLAVE_APP);
  if (texto === null) return null;
  const r = interpretar(texto);
  return r.ok ? r.estado : null;
}

export type Ejecucion = Aplicacion & { error: string | null };

/**
 * Aplica un comando y lo guarda. Solo si el guardado sale bien se devuelve el estado
 * nuevo; si falla, se devuelve el estado de partida y el error, y el comando puede
 * reintentarse con el mismo id.
 */
export function ejecutar(enMemoria: EstadoV2, cmd: Comando, adaptador: Adaptador): Ejecucion {
  // Lo guardado es la verdad: si otra pestaña escribió (o se restauró una copia), se trabaja sobre eso.
  const fallo = (estado: EstadoV2, error: string): Ejecucion => ({ estado, resultado: { ok: false, codigo: "guardado-fallido", mensaje: error }, repetido: false, error });
  let guardado: EstadoV2 | null;
  try {
    guardado = leerGuardado(adaptador);
  } catch (err) {
    return fallo(enMemoria, mensajeError(err));
  }
  const base = guardado && guardado.revision !== enMemoria.revision ? guardado : enMemoria;
  const r = aplicarComando(base, cmd);
  if (!r.resultado.ok || r.repetido) return { ...r, error: null };
  const g = guardar(adaptador, r.estado);
  if (!g.ok) return fallo(base, g.error);
  return { ...r, error: null };
}

/** Restaura una copia (con confirmación previa en la interfaz). Si algo falla, no toca nada. */
export function restaurar(adaptador: Adaptador, texto: string): Interpretacion & { error?: string } {
  const r = interpretar(texto);
  if (!r.ok) return r;
  const g = guardar(adaptador, r.estado);
  if (!g.ok) return { ok: false, problemas: [g.error], error: g.error };
  return r;
}
