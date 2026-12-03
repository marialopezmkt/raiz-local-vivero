import { describe, it, expect } from "vitest";
import { aplicarComando } from "@/dominio/comandos";
import { conciliarLiquidacion, conciliarPanel, reconstruirPedido } from "@/dominio/conciliacion";
import { resumenVentas, serieMensual, SIN_FILTRO, TODOS_LOS_ESTADOS } from "@/dominio/metricas";
import { problemasV2 } from "@/dominio/persistencia";
import { periodoDe } from "@/dominio/reloj";
import { stockDe } from "@/dominio/reglas";
import { crearSemilla, STOCK_DISPONIBLE_SEMILLA } from "@/dominio/semilla";
import { AHORA, cmd, ok } from "./fixture";

const s = crearSemilla(AHORA);
const e = s.entidades;
const cancelados = new Set(e.pedidos.filter((p) => p.cancelacion).map((p) => p.id));
/** Cuenta solo partes de pedidos vigentes (las de pedidos cancelados no cuentan para los mínimos). */
const contar = (estado: string) => e.partes.filter((p) => p.estado === estado && !cancelados.has(p.pedidoId)).length;

describe("semilla: datos de arranque del encargo", () => {
  it("es válida: ids únicos y todas las referencias existen", () => {
    expect(problemasV2(s)).toEqual([]);
  });

  it("es determinística para un mismo instante", () => {
    expect(crearSemilla(AHORA)).toEqual(s);
  });

  it("también se arma bien en la fecha de revisión", () => {
    expect(problemasV2(crearSemilla("2026-12-20T15:00:00.000Z"))).toEqual([]);
    expect(problemasV2(crearSemilla("2027-01-03T12:00:00.000Z"))).toEqual([]);
  });

  it("tiene 50 pedidos y las partes mínimas por estado", () => {
    expect(e.pedidos).toHaveLength(50);
    expect(contar("Pendiente")).toBeGreaterThanOrEqual(6);
    expect(contar("Rechazada")).toBe(4);
    expect(contar("Cancelada")).toBe(1);
    expect(contar("Confirmada")).toBeGreaterThanOrEqual(8);
    expect(contar("Entregada") + contar("Realizada")).toBeGreaterThanOrEqual(25);
    expect(e.liquidaciones).toHaveLength(3);
  });

  it("tiene el vivero y 5 proveedores asociados, las 14 ofertas y 18 clientes, todos con pedidos", () => {
    expect(e.proveedores.map((p) => p.esPropio)).toEqual([true, false, false, false, false, false]);
    expect(e.ofertas).toHaveLength(14);
    expect(new Set(e.clientes.map((c) => c.rut)).size).toBe(18);
    expect(new Set(e.pedidos.map((p) => p.clienteId)).size).toBe(18);
    for (const estado of TODOS_LOS_ESTADOS) expect(contar(estado), estado).toBeGreaterThan(0);
  });

  it("deja el quillay con 2 y el resto con el stock del catálogo", () => {
    for (const [ofertaId, disponible] of Object.entries(STOCK_DISPONIBLE_SEMILLA)) {
      expect(stockDe(e, ofertaId).disponible, ofertaId).toBe(disponible);
    }
    expect(STOCK_DISPONIBLE_SEMILLA["of-quillay"]).toBe(2);
  });

  it("no cambia los precios del catálogo del encargo", () => {
    expect(e.ofertas.every((o) => o.versiones.length === 1)).toBe(true);
  });

  it("tiene 6 comandos: 5 aplicados con revisiones consecutivas y 1 rechazado sin evento", () => {
    expect(s.comandos).toHaveLength(6);
    const aplicados = s.comandos.filter((c) => c.resultado.ok);
    expect(aplicados).toHaveLength(5);
    expect(aplicados.map((c) => (c.resultado.ok ? c.resultado.revision : 0))).toEqual([s.revision - 4, s.revision - 3, s.revision - 2, s.revision - 1, s.revision]);
    const rechazado = s.comandos.find((c) => !c.resultado.ok)!;
    expect(rechazado.resultado).toMatchObject({ ok: false, codigo: "sin-stock", mensaje: "Quillay: quedan 2 y se necesitan 3." });
    expect(s.eventos.some((ev) => ev.comandoId === rechazado.id)).toBe(false);
    const ids = new Set(s.comandos.map((c) => c.id));
    expect(s.eventos.every((ev) => ids.has(ev.comandoId))).toBe(true);
  });

  it("los comandos de la semilla no se vuelven a ejecutar: reenviarlos no tiene efecto", () => {
    for (const c of s.comandos) {
      const r = aplicarComando(s, c);
      expect(r.repetido).toBe(true);
      expect(r.estado).toBe(s);
    }
  });

  it("tiene 2 propuestas de reasignación (pendiente y rechazada) y 1 ajuste sin aplicar, con actores distintos", () => {
    const tipos = e.propuestas.map((p) => `${p.tipo}:${p.estado}`);
    expect(tipos).toEqual(expect.arrayContaining(["reasignacion:Pendiente", "reasignacion:Rechazada", "ajuste:Pendiente"]));
    for (const p of e.propuestas.filter((x) => x.decisorId)) expect(p.decisorId).not.toBe(p.creadorId);
    expect(e.ajustes).toHaveLength(0);
    // Las propuestas no alteraron recursos: las partes reasignables siguen Rechazadas.
    const pendiente = e.propuestas.find((p) => p.tipo === "reasignacion" && p.estado === "Pendiente")!;
    expect(e.partes.find((p) => p.id === pendiente.registro.id)!.estado).toBe("Rechazada");
  });

  it("guarda una reasignación vieja aceptada en el historial de su parte", () => {
    const conHistorial = e.partes.filter((p) => p.historial.length > 0);
    expect(conHistorial).toHaveLength(1);
    expect(conHistorial[0].historial[0]).toMatchObject({ proveedorId: "prov-nativas", estado: "Rechazada" });
  });

  it("el ajuste pendiente lo puede aprobar otra persona y no reescribe la liquidación", () => {
    const ajuste = e.propuestas.find((p) => p.tipo === "ajuste")!;
    const liq = e.liquidaciones.find((l) => l.id === ajuste.registro.id)!;
    const despues = ok(s, cmd("decidirPropuesta", { entidad: "propuesta", id: ajuste.id }, "act-admin-2", { decision: "Aceptada" }, null));
    expect(despues.entidades.ajustes).toHaveLength(1);
    expect(despues.entidades.liquidaciones.find((l) => l.id === liq.id)).toEqual(liq);
  });

  it("tiene ventas en los 6 meses del gráfico", () => {
    const serie = serieMensual(e, periodoDe(AHORA, "America/Santiago"));
    expect(serie.filter((m) => m.venta > 0).length).toBeGreaterThanOrEqual(5);
    expect(serie.every((m) => m.comision <= m.venta)).toBe(true);
  });
});

describe("semilla: conciliación", () => {
  it("el panel coincide con el listado sin filtro, por mes y por proveedor", () => {
    const mes = periodoDe(AHORA, "America/Santiago");
    for (const filtro of [SIN_FILTRO, { periodo: mes, proveedorId: null }, { periodo: null, proveedorId: "prov-nativas" }]) {
      const chequeos = conciliarPanel(e, filtro);
      expect(chequeos.filter((c) => !c.coincide)).toEqual([]);
    }
    expect(resumenVentas(e, SIN_FILTRO).ventaTotal).toBeGreaterThan(0);
  });

  it("cada liquidación cierra contra sus líneas, sus partes y su CSV", () => {
    for (const liq of e.liquidaciones) expect(conciliarLiquidacion(e, liq).filter((c) => !c.coincide)).toEqual([]);
  });

  it("un pedido de la semilla se informa sin eventos; uno nuevo se reconstruye desde sus eventos", () => {
    expect(reconstruirPedido(s, "ped-1").every((r) => r.sinEventos)).toBe(true);
    const nuevo = ok(
      s,
      cmd(
        "crearPedido",
        { entidad: "pedido", id: "nuevo" },
        "act-cli-carla",
        { clienteId: "cli-carla", lineas: [{ ofertaId: "of-lavanda", cantidad: 2, fechaServicio: null }, { ofertaId: "of-agave", cantidad: 1, fechaServicio: null }], entrega: { modo: "retiro", sedeId: "sede-costa" } },
        null,
      ),
    );
    const parte = nuevo.entidades.partes.find((p) => p.pedidoId === "ped-51" && p.proveedorId === "prov-suculentas")!;
    const confirmado = ok(nuevo, cmd("confirmarParte", { entidad: "parte", id: parte.id }, "act-prov-suculentas", {}, parte.revision));
    const r = reconstruirPedido(confirmado, "ped-51");
    expect(r).toHaveLength(2);
    expect(r.every((x) => !x.sinEventos && x.coincide)).toBe(true);
  });
});
