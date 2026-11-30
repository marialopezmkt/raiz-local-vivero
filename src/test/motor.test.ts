import { describe, it, expect } from "vitest";
import { aplicarComando } from "@/dominio/comandos";
import { comisionDe, formatearCLP } from "@/dominio/dinero";
import { csvLiquidacion, netoConAjustes, partesLiquidables } from "@/dominio/liquidacion";
import { metricasProveedores, partesFiltradas, resumenVentas, SIN_FILTRO, serieMensual, topOfertas } from "@/dominio/metricas";
import { fechaLocal, lunesDe } from "@/dominio/reloj";
import { costoDespacho, cupoDe, estadoPedido, partesDePedido, stockDe, totalesDe, totalPedido } from "@/dominio/reglas";
import type { EstadoV2 } from "@/dominio/tipos";
import { AHORA, cmd, estadoBase, mover, ok, parteDe, pedir } from "./fixture";

const CASO = [
  { ofertaId: "of-lavanda", cantidad: 10 },
  { ofertaId: "of-quillay", cantidad: 6 },
  { ofertaId: "of-instalacion-riego", cantidad: 1, fechaServicio: "2026-12-07" },
];

function casoResuelto(): EstadoV2 {
  const r = pedir(estadoBase(), CASO);
  expect(r.resultado).toMatchObject({ ok: true });
  return r.estado;
}

describe("dinero", () => {
  it("redondea la comisión al peso, mitad hacia arriba", () => {
    expect(comisionDe(89400, 1800)).toBe(16092);
    expect(comisionDe(85000, 1500)).toBe(12750);
    expect(comisionDe(4200, 1250)).toBe(525);
    expect(comisionDe(1, 5000)).toBe(1); // 0,5 → 1
    expect(comisionDe(1, 4999)).toBe(0);
  });

  it("muestra los montos con CLP para que no se lean como otra moneda", () => {
    expect(formatearCLP(219400)).toBe("$219.400 CLP");
    expect(formatearCLP(-1000)).toBe("−$1.000 CLP");
  });
});

describe("criterio 1 y caso resuelto del encargo", () => {
  it("crea una parte por proveedor y el total es la suma de las partes más el despacho", () => {
    const s = casoResuelto();
    const pedido = s.entidades.pedidos[0];
    const partes = partesDePedido(s.entidades, pedido.id);
    expect(partes.map((p) => p.proveedorId)).toEqual(["prov-vivero", "prov-nativas", "prov-riego"]);
    expect(partes.map((p) => p.estado)).toEqual(["Pendiente", "Pendiente", "Pendiente"]);
    expect(totalPedido(pedido, partes)).toEqual({ partes: 219400, despacho: 0, total: 219400 });
    expect(estadoPedido(pedido, partes)).toBe("Enviado");
  });

  it("reproduce comisiones y netos: $73.308, $72.250 y $16.092 + $12.750", () => {
    const s = casoResuelto();
    expect(totalesDe(parteDe(s, "prov-vivero").lineas)).toEqual({ bruto: 45000, comision: 0, neto: 45000 });
    expect(totalesDe(parteDe(s, "prov-nativas").lineas)).toEqual({ bruto: 89400, comision: 16092, neto: 73308 });
    expect(totalesDe(parteDe(s, "prov-riego").lineas)).toEqual({ bruto: 85000, comision: 12750, neto: 72250 });
  });
});

describe("criterio 2: comisión por categoría y vivero propio sin liquidación", () => {
  it("congela el porcentaje de la categoría en cada línea; lo propio va en 0", () => {
    const r = pedir(estadoBase(), [
      { ofertaId: "of-lavanda", cantidad: 1 },
      { ofertaId: "of-agave", cantidad: 1 },
      { ofertaId: "of-sustrato", cantidad: 1 },
      { ofertaId: "of-cerco", cantidad: 1, fechaServicio: "2026-12-10" },
    ]);
    const bps = Object.fromEntries(r.estado.entidades.partes.flatMap((p) => p.lineas).map((l) => [l.ofertaId, l.comisionBps]));
    expect(bps).toEqual({ "of-lavanda": 0, "of-agave": 1800, "of-sustrato": 1200, "of-cerco": 1500 });
  });

  it("rechaza liquidar al vivero propio", () => {
    const r = aplicarComando(
      estadoBase(),
      cmd("confirmarLiquidacion", { entidad: "proveedor", id: "prov-vivero" }, "act-admin", { periodo: "2026-12", partes: [] }, null),
    );
    expect(r.resultado).toMatchObject({ ok: false, mensaje: "Lo propio del vivero no genera liquidación." });
  });
});

describe("criterio 3: stock y cupo", () => {
  it("confirmar descuenta el stock y rechazar lo devuelve", () => {
    let s = casoResuelto();
    expect(stockDe(s.entidades, "of-quillay")).toMatchObject({ disponible: 25, reservado: 0 });
    s = mover(s, "confirmarParte", parteDe(s, "prov-nativas").id).estado;
    expect(stockDe(s.entidades, "of-quillay")).toMatchObject({ disponible: 19, reservado: 6 });
    s = mover(s, "rechazarParte", parteDe(s, "prov-nativas").id, { motivo: "Se secaron en la helada" }).estado;
    expect(parteDe(s, "prov-nativas").estado).toBe("Rechazada");
    expect(stockDe(s.entidades, "of-quillay")).toMatchObject({ disponible: 25, reservado: 0 });
  });

  it("un pedido pendiente no reserva; si al confirmar ya no alcanza, se rechaza sin cambiar nada", () => {
    let s = estadoBase({ "of-quillay": 2 });
    s = pedir(s, [{ ofertaId: "of-quillay", cantidad: 2 }]).estado;
    s = pedir(s, [{ ofertaId: "of-quillay", cantidad: 2 }]).estado;
    s = mover(s, "confirmarParte", parteDe(s, "prov-nativas", 1).id).estado;
    expect(stockDe(s.entidades, "of-quillay").disponible).toBe(0);
    const r = mover(s, "confirmarParte", parteDe(s, "prov-nativas", 2).id);
    expect(r.resultado).toMatchObject({ ok: false, codigo: "sin-stock", mensaje: "No se puede confirmar. Quillay: sin stock." });
    expect(r.estado).toBe(s);
  });

  it("con stock en cero no se puede pedir, y avisa cuántas quedan", () => {
    const s = estadoBase({ "of-quillay": 2 });
    expect(pedir(s, [{ ofertaId: "of-quillay", cantidad: 3 }]).resultado).toMatchObject({
      ok: false,
      codigo: "sin-stock",
      mensaje: "Quillay: quedan 2 y se necesitan 3.",
    });
  });

  it("el cupo es por semana (lunes a domingo) y se reinicia el lunes", () => {
    let s = pedir(estadoBase(), [{ ofertaId: "of-instalacion-riego", cantidad: 6, fechaServicio: "2026-12-07" }]).estado;
    s = mover(s, "confirmarParte", parteDe(s, "prov-riego").id).estado;
    const oferta = s.entidades.ofertas.find((o) => o.id === "of-instalacion-riego")!;
    expect(cupoDe(s.entidades, oferta, "2026-12-13")).toMatchObject({ semana: "2026-12-07", tomado: 6, disponible: 0 });
    expect(cupoDe(s.entidades, oferta, "2026-12-14")).toMatchObject({ semana: "2026-12-14", tomado: 0, disponible: 6 });
    expect(pedir(s, [{ ofertaId: "of-instalacion-riego", cantidad: 1, fechaServicio: "2026-12-09" }]).resultado).toMatchObject({
      ok: false,
      codigo: "sin-cupo",
      mensaje: "Instalación de riego por goteo hasta 50 m²: semana completa (semana del 07/12/2026).",
    });
    expect(pedir(s, [{ ofertaId: "of-instalacion-riego", cantidad: 1, fechaServicio: "2026-12-14" }]).resultado).toMatchObject({ ok: true });
  });

  it("cancelar el pedido libera lo reservado", () => {
    let s = casoResuelto();
    s = mover(s, "confirmarParte", parteDe(s, "prov-nativas").id).estado;
    const pedido = s.entidades.pedidos[0];
    s = ok(s, cmd("cancelarPedido", { entidad: "pedido", id: pedido.id }, "act-ventas", { motivo: "La clienta cambió de idea" }, pedido.revision));
    expect(stockDe(s.entidades, "of-quillay").disponible).toBe(25);
    expect(estadoPedido(s.entidades.pedidos[0], partesDePedido(s.entidades, pedido.id))).toBe("Cancelado");
  });
});

describe("criterio 4 y 10: reasignación y proveedor y comisión congelados", () => {
  function conQuillayRechazado() {
    let s = casoResuelto();
    s = mover(s, "rechazarParte", parteDe(s, "prov-nativas").id, { motivo: "No tenemos quillay de 10 litros" }).estado;
    return s;
  }
  const proponer = (s: EstadoV2, ofertaId: string, actorId = "act-ventas") => {
    const parte = parteDe(s, "prov-nativas") ?? s.entidades.partes.find((p) => p.id === "par-1-2")!;
    return aplicarComando(
      s,
      cmd(
        "proponerReasignacion",
        { entidad: "parte", id: parte.id },
        actorId,
        { reemplazos: [{ lineaId: parte.lineas[0].id, ofertaId }], motivo: "El productor rechazó la parte" },
        parte.revision,
      ),
    );
  };

  it("solo acepta reemplazos de la misma categoría", () => {
    const r = proponer(conQuillayRechazado(), "of-sustrato");
    expect(r.resultado).toMatchObject({ ok: false, codigo: "datos-invalidos" });
  });

  it("no acepta reemplazos del mismo proveedor que rechazó la parte, y no escribe nada", () => {
    const s0 = conQuillayRechazado();
    const r = proponer(s0, "of-romerillo");
    expect(r.resultado).toMatchObject({ ok: false, codigo: "datos-invalidos" });
    expect(r.estado).toEqual(s0);
  });

  it("la propuesta muestra total anterior y nuevo y no cambia la parte hasta que la clienta acepta", () => {
    const s0 = conQuillayRechazado();
    const s = proponer(s0, "of-agave").estado;
    const prop = s.entidades.propuestas[0];
    expect(prop.cambios).toMatchObject({ tipo: "reasignacion", totalAnterior: 89400, totalNuevo: 75000, proveedorNuevoId: "prov-suculentas" });
    expect(s.entidades.partes.find((p) => p.id === "par-1-2")).toEqual(s0.entidades.partes.find((p) => p.id === "par-1-2"));
  });

  it("Ventas no puede aceptar por la clienta; la clienta acepta y queda versión nueva con el costo anterior en el historial", () => {
    let s = proponer(conQuillayRechazado(), "of-agave").estado;
    const prop = s.entidades.propuestas[0];
    const porVentas = aplicarComando(s, cmd("decidirPropuesta", { entidad: "propuesta", id: prop.id }, "act-admin", { decision: "Aceptada" }, null));
    expect(porVentas.resultado).toMatchObject({ ok: false, codigo: "permiso" });

    s = ok(s, cmd("decidirPropuesta", { entidad: "propuesta", id: prop.id }, "act-cli-carla", { decision: "Aceptada" }, null));
    const parte = s.entidades.partes.find((p) => p.id === "par-1-2")!;
    expect(parte).toMatchObject({ proveedorId: "prov-suculentas", estado: "Pendiente", version: 2 });
    expect(parte.lineas[0]).toMatchObject({ ofertaId: "of-agave", precioUnitario: 12500, cantidad: 6, comisionBps: 1800 });
    expect(parte.historial[0]).toMatchObject({ version: 1, proveedorId: "prov-nativas", estado: "Rechazada" });
    expect(parte.historial[0].lineas[0]).toMatchObject({ ofertaId: "of-quillay", precioUnitario: 14900 });
    const pedido = s.entidades.pedidos[0];
    expect(totalPedido(pedido, partesDePedido(s.entidades, pedido.id)).total).toBe(45000 + 75000 + 85000);
  });

  it("si la parte cambió desde la propuesta, aceptar se rechaza sin escribir", () => {
    let s = proponer(conQuillayRechazado(), "of-agave").estado;
    // Se simula un cambio de la parte después de la propuesta.
    s = { ...s, entidades: { ...s.entidades, partes: s.entidades.partes.map((p) => (p.id === "par-1-2" ? { ...p, revision: p.revision + 1 } : p)) } };
    const r = aplicarComando(s, cmd("decidirPropuesta", { entidad: "propuesta", id: "prop-1" }, "act-cli-carla", { decision: "Aceptada" }, null));
    expect(r.resultado).toMatchObject({ ok: false, codigo: "revision-desactualizada" });
    expect(r.estado).toBe(s);
  });

  it("una oferta nueva más cara no modifica una obra aceptada; el cambio registra versión nueva y conserva el costo anterior", () => {
    let s = casoResuelto();
    const obra = parteDe(s, "prov-riego");
    s = mover(s, "confirmarParte", obra.id).estado;
    const oferta = s.entidades.ofertas.find((o) => o.id === "of-instalacion-riego")!;
    s = ok(s, cmd("cambiarPrecioOferta", { entidad: "oferta", id: oferta.id }, "act-prov-riego", { precio: 95000 }, oferta.revision));
    const nueva = s.entidades.ofertas.find((o) => o.id === "of-instalacion-riego")!;
    expect(nueva.versiones.map((v) => [v.version, v.precio])).toEqual([
      [1, 85000],
      [2, 95000],
    ]);
    const aceptada = s.entidades.partes.find((p) => p.id === obra.id)!;
    expect(aceptada.lineas[0]).toMatchObject({ precioUnitario: 85000, ofertaVersion: 1, comisionBps: 1500 });
    expect(totalesDe(aceptada.lineas)).toEqual({ bruto: 85000, comision: 12750, neto: 72250 });

    s = pedir(s, [{ ofertaId: "of-instalacion-riego", cantidad: 1, fechaServicio: "2026-12-08" }]).estado;
    expect(parteDe(s, "prov-riego", 2).lineas[0]).toMatchObject({ precioUnitario: 95000, ofertaVersion: 2 });
  });

  it("cambiar la comisión rige para pedidos nuevos y no toca las líneas confirmadas", () => {
    let s = casoResuelto();
    s = ok(s, cmd("cambiarComision", { entidad: "configuracion", id: "configuracion" }, "act-admin", { categoria: "planta", bps: 2000 }, 1));
    expect(parteDe(s, "prov-nativas", 1).lineas[0].comisionBps).toBe(1800);
    s = pedir(s, [{ ofertaId: "of-quillay", cantidad: 1 }]).estado;
    expect(parteDe(s, "prov-nativas", 2).lineas[0].comisionBps).toBe(2000);
  });
});

describe("criterio 6: despacho", () => {
  const config = estadoBase().entidades.configuracion;
  it("retiro gratis, gratis desde $100.000 y por región en el resto", () => {
    expect(costoDespacho({ modo: "retiro", sedeId: "sede-costa" }, 5000, config)).toBe(0);
    const d = (region: "ohiggins" | "metropolitana" | "resto") => ({ modo: "despacho" as const, region, comuna: "x", direccion: "y" });
    expect(costoDespacho(d("ohiggins"), 99999, config)).toBe(8000);
    expect(costoDespacho(d("metropolitana"), 99999, config)).toBe(15000);
    expect(costoDespacho(d("resto"), 99999, config)).toBe(25000);
    expect(costoDespacho(d("resto"), 100000, config)).toBe(0);
  });

  it("el pedido congela el costo de despacho y lo suma al total", () => {
    const s = pedir(estadoBase(), [{ ofertaId: "of-lavanda", cantidad: 2 }], {
      modo: "despacho",
      region: "metropolitana",
      comuna: "Ñuñoa",
      direccion: "Av. Siempre Verde 10",
    }).estado;
    const pedido = s.entidades.pedidos[0];
    expect(totalPedido(pedido, partesDePedido(s.entidades, pedido.id))).toEqual({ partes: 9000, despacho: 15000, total: 24000 });
  });
});

describe("criterio 7: servicios con 5 días de anticipación (reloj fijo, límite inclusivo)", () => {
  it("acepta justo 5 días después y rechaza 4", () => {
    const s = estadoBase();
    expect(pedir(s, [{ ofertaId: "of-cerco", cantidad: 10, fechaServicio: "2026-12-05" }]).resultado).toMatchObject({ ok: true });
    expect(pedir(s, [{ ofertaId: "of-cerco", cantidad: 10, fechaServicio: "2026-12-04" }]).resultado).toMatchObject({
      ok: false,
      codigo: "anticipacion",
      mensaje: "Cerco de coligüe: Los servicios se piden con 5 días de anticipación: la primera fecha posible es el 05/12/2026.",
    });
  });

  it("cuenta los días en hora de Santiago, no en UTC", () => {
    // 01/12 02:00 UTC = 30/11 23:00 en Santiago: la primera fecha sigue siendo el 05/12.
    const noche = "2026-12-01T02:00:00.000Z";
    expect(fechaLocal(noche, "America/Santiago")).toBe("2026-11-30");
    expect(pedir(estadoBase(), [{ ofertaId: "of-cerco", cantidad: 1, fechaServicio: "2026-12-05" }], undefined, noche).resultado).toMatchObject({ ok: true });
  });

  it("los servicios solo se hacen en comunas de la región", () => {
    const r = pedir(estadoBase(), [{ ofertaId: "of-cerco", cantidad: 1, fechaServicio: "2026-12-10" }], { modo: "retiro", sedeId: "sede-costa" });
    expect(r.resultado).toMatchObject({ ok: false, codigo: "comuna-fuera-de-region" });
  });

  it("la semana empieza el lunes", () => {
    expect(lunesDe("2026-12-06")).toBe("2026-11-30");
    expect(lunesDe("2026-12-07")).toBe("2026-12-07");
  });
});

describe("criterio 11: idempotencia", () => {
  it("el mismo id con los mismos datos produce un solo efecto y devuelve el mismo resultado", () => {
    const s0 = estadoBase();
    const c = cmd("crearPedido", { entidad: "pedido", id: "nuevo" }, "act-cli-carla", { clienteId: "cli-carla", lineas: [{ ofertaId: "of-lavanda", cantidad: 1, fechaServicio: null }], entrega: { modo: "retiro", sedeId: "sede-costa" } }, null);
    const r1 = aplicarComando(s0, c);
    const r2 = aplicarComando(r1.estado, { ...c, instante: "2026-11-30T15:00:05.000Z" });
    expect(r2.repetido).toBe(true);
    expect(r2.estado).toBe(r1.estado);
    expect(r2.resultado).toEqual(r1.resultado);
    expect(r2.estado.entidades.pedidos).toHaveLength(1);
    expect(r2.estado.revision).toBe(2);
  });

  it("el mismo id con otros datos se rechaza sin escribir", () => {
    const c = cmd("crearPedido", { entidad: "pedido", id: "nuevo" }, "act-cli-carla", { clienteId: "cli-carla", lineas: [{ ofertaId: "of-lavanda", cantidad: 1, fechaServicio: null }], entrega: { modo: "retiro", sedeId: "sede-costa" } }, null);
    const s1 = aplicarComando(estadoBase(), c).estado;
    const r = aplicarComando(s1, { ...c, datos: { ...c.datos, lineas: [{ ofertaId: "of-lavanda", cantidad: 5, fechaServicio: null }] } });
    expect(r.resultado).toMatchObject({ ok: false, codigo: "id-repetido-otros-datos" });
    expect(r.estado).toBe(s1);
  });
});

describe("criterio 12: revisión desactualizada o requisito inválido", () => {
  it("una revisión vieja da conflicto explícito y no escribe", () => {
    const s = casoResuelto();
    const parte = parteDe(s, "prov-nativas");
    const r = aplicarComando(s, cmd("confirmarParte", { entidad: "parte", id: parte.id }, "act-prov-nativas", {}, parte.revision - 1));
    expect(r.resultado).toMatchObject({ ok: false, codigo: "revision-desactualizada" });
    if (!r.resultado.ok) expect(r.resultado.mensaje).toContain("tenías la revisión 0 y ahora es la 1");
    expect(r.estado).toBe(s);
  });

  it("un rechazo sin motivo dice qué falta y no escribe", () => {
    const s = casoResuelto();
    const r = mover(s, "rechazarParte", parteDe(s, "prov-nativas").id, { motivo: "   " });
    expect(r.resultado).toMatchObject({ ok: false, mensaje: "Contanos por qué rechazás la parte." });
    expect(r.estado).toBe(s);
  });

  it("un proveedor no puede mover partes de otro", () => {
    const s = casoResuelto();
    const r = mover(s, "confirmarParte", parteDe(s, "prov-nativas").id, {}, "act-prov-riego");
    expect(r.resultado).toMatchObject({ ok: false, codigo: "permiso" });
  });

  it("no permite saltear estados", () => {
    const s = casoResuelto();
    const r = mover(s, "marcarEntregada", parteDe(s, "prov-nativas").id, {}, "act-ventas");
    expect(r.resultado).toMatchObject({ ok: false, codigo: "transicion-invalida", mensaje: "Una parte Pendiente no puede pasar a Entregada." });
  });
});

describe("criterio 5 y 14: liquidación y ajustes", () => {
  const DIC = "2026-12-08T15:00:00.000Z";
  function entregado(pagado: boolean): EstadoV2 {
    let s = casoResuelto();
    for (const prov of ["prov-vivero", "prov-nativas", "prov-riego"]) s = mover(s, "confirmarParte", parteDe(s, prov).id).estado;
    for (const prov of ["prov-vivero", "prov-nativas"]) s = mover(s, "marcarLista", parteDe(s, prov).id).estado;
    for (const prov of ["prov-vivero", "prov-nativas"]) s = mover(s, "marcarEntregada", parteDe(s, prov).id, {}, "act-ventas", DIC).estado;
    s = mover(s, "marcarRealizada", parteDe(s, "prov-riego").id, {}, undefined, DIC).estado;
    if (pagado) {
      const pedido = s.entidades.pedidos[0];
      s = ok(s, cmd("marcarPagado", { entidad: "pedido", id: pedido.id }, "act-ventas", {}, pedido.revision));
    }
    return s;
  }
  const liquidar = (s: EstadoV2, proveedorId: string, partes: string[]) =>
    aplicarComando(s, cmd("confirmarLiquidacion", { entidad: "proveedor", id: proveedorId }, "act-admin", { periodo: "2026-12", partes }, null));

  it("no entran partes de pedidos sin pagar", () => {
    const s = entregado(false);
    expect(partesLiquidables(s.entidades, "prov-nativas", "2026-12")).toEqual([]);
    expect(liquidar(s, "prov-nativas", []).resultado).toMatchObject({ ok: false });
  });

  it("liquida bruto − comisión y la parte liquidada no vuelve a entrar", () => {
    let s = entregado(true);
    expect(estadoPedido(s.entidades.pedidos[0], partesDePedido(s.entidades, "ped-1"))).toBe("Completo");
    const lineas = partesLiquidables(s.entidades, "prov-riego", "2026-12");
    expect(lineas).toEqual([{ parteId: "par-1-3", pedidoId: "ped-1", bruto: 85000, comision: 12750, neto: 72250 }]);
    s = liquidar(s, "prov-riego", ["par-1-3"]).estado;
    expect(s.entidades.liquidaciones[0]).toMatchObject({ numero: 1, bruto: 85000, comision: 12750, neto: 72250 });
    expect(parteDe(s, "prov-riego").estado).toBe("Liquidada");
    expect(partesLiquidables(s.entidades, "prov-riego", "2026-12")).toEqual([]);
    expect(liquidar(s, "prov-riego", ["par-1-3"]).resultado).toMatchObject({ ok: false });
    // Una parte liquidada ya no se mueve.
    expect(mover(s, "rechazarParte", "par-1-3", { motivo: "x" }).resultado).toMatchObject({ ok: false, codigo: "transicion-invalida" });
  });

  it("si la lista de partes cambió mientras se miraba, no confirma", () => {
    const s = entregado(true);
    const r = liquidar(s, "prov-nativas", []);
    expect(r.resultado).toMatchObject({ ok: false, codigo: "revision-desactualizada" });
    expect(r.estado).toBe(s);
  });

  it("un ajuste lo autoriza otra persona y crea un registro vinculado sin reescribir la liquidación", () => {
    let s = liquidar(entregado(true), "prov-nativas", ["par-1-2"]).estado;
    const liq = s.entidades.liquidaciones[0];
    s = ok(s, cmd("proponerAjuste", { entidad: "liquidacion", id: liq.id }, "act-admin", { monto: -2000, motivo: "Una planta llegó dañada" }, 1));
    const prop = s.entidades.propuestas[0];
    const mismo = aplicarComando(s, cmd("decidirPropuesta", { entidad: "propuesta", id: prop.id }, "act-admin", { decision: "Aceptada" }, null));
    expect(mismo.resultado).toMatchObject({ ok: false, codigo: "mismo-actor" });
    s = ok(s, cmd("decidirPropuesta", { entidad: "propuesta", id: prop.id }, "act-admin-2", { decision: "Aceptada" }, null));
    expect(s.entidades.ajustes[0]).toMatchObject({ liquidacionId: liq.id, propuestaId: prop.id, monto: -2000, autorizadoPor: "act-admin-2" });
    expect(s.entidades.liquidaciones[0]).toEqual(liq);
    expect(netoConAjustes(s.entidades, liq)).toBe(73308 - 2000);
    const csv = csvLiquidacion(s.entidades, s.entidades.liquidaciones[0]);
    expect(csv).toContain("Total;;;89400;16092;73308");
    expect(csv).toContain("Neto con ajustes;;;;;71308");
  });
});

describe("criterio 8 y 15: panel, listados y «Sin datos»", () => {
  it("sin datos aplicables devuelve null (la interfaz muestra «Sin datos»), nunca 0", () => {
    const e = estadoBase().entidades;
    expect(resumenVentas(e, SIN_FILTRO).ticketPromedio).toBeNull();
    const m = metricasProveedores(e).find((x) => x.proveedorId === "prov-nativas")!;
    expect(m.tasaRechazo).toBeNull();
    expect(m.horasConfirmacion).toBeNull();
  });

  it("el panel suma lo mismo que el listado filtrado", () => {
    let s = casoResuelto();
    s = mover(s, "confirmarParte", parteDe(s, "prov-nativas").id, {}, undefined, "2026-11-30T18:00:00.000Z").estado;
    s = mover(s, "rechazarParte", parteDe(s, "prov-riego").id, { motivo: "Sin técnico esa semana" }).estado;
    const resumen = resumenVentas(s.entidades, SIN_FILTRO);
    expect(resumen.ventaTotal).toBe(89400);
    expect(resumen.comision).toBe(16092);
    expect(resumen.partesPorEstado).toMatchObject({ Pendiente: 1, Confirmada: 1, Rechazada: 1 });
    const listado = partesFiltradas(s.entidades, { periodo: "2026-11", proveedorId: null });
    expect(listado.filter((x) => x.parte.estado === "Confirmada").reduce((t, x) => t + totalesDe(x.parte.lineas).bruto, 0)).toBe(resumen.ventaTotal);
    expect(resumenVentas(s.entidades, { periodo: "2026-10", proveedorId: null }).ticketPromedio).toBeNull();

    const nativas = metricasProveedores(s.entidades).find((x) => x.proveedorId === "prov-nativas")!;
    expect(nativas).toMatchObject({ respuestas: 1, rechazos: 0, tasaRechazo: 0, horasConfirmacion: 3 });
    const riego = metricasProveedores(s.entidades).find((x) => x.proveedorId === "prov-riego")!;
    expect(riego).toMatchObject({ tasaRechazo: 1, horasConfirmacion: null });

    expect(topOfertas(s.entidades, SIN_FILTRO)[0]).toMatchObject({ ofertaId: "of-quillay", monto: 89400 });
    const serie = serieMensual(s.entidades, "2026-11");
    expect(serie.map((x) => x.periodo)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(serie.at(-1)).toEqual({ periodo: "2026-11", venta: 89400, comision: 16092 });
  });

  it("los pedidos cancelados no cuentan en el panel ni en el listado", () => {
    let s = casoResuelto();
    s = mover(s, "confirmarParte", parteDe(s, "prov-nativas").id).estado;
    s = ok(s, cmd("cancelarPedido", { entidad: "pedido", id: "ped-1" }, "act-ventas", { motivo: "Prueba" }, 1));
    expect(resumenVentas(s.entidades, SIN_FILTRO).ventaTotal).toBe(0);
    expect(partesFiltradas(s.entidades, SIN_FILTRO)).toHaveLength(0);
  });
});

it("el instante de las pruebas es lunes 30/11 en Santiago", () => {
  expect(fechaLocal(AHORA, "America/Santiago")).toBe("2026-11-30");
});
