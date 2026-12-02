import { describe, it, expect } from "vitest";
import { aplicarComando } from "@/dominio/comandos";
import { conciliarPanel, reconstruirPedido } from "@/dominio/conciliacion";
import { metricasProveedores, resumenVentas, SIN_FILTRO } from "@/dominio/metricas";
import { problemasV2 } from "@/dominio/persistencia";
import { estadoPedido, partesDePedido, stockDe, totalPedido } from "@/dominio/reglas";
import { enlaceWhatsApp, resumenPedido } from "@/dominio/resumen";
import { crearSemilla } from "@/dominio/semilla";
import type { EstadoV2 } from "@/dominio/tipos";
import { AHORA, cmd, estadoBase, mover, ok, parteDe, pedir } from "./fixture";

const CARLA = "act-cli-carla";
const cancelar = (s: EstadoV2, parteId: string, motivo = "Ya no lo necesito", actorId = CARLA) => mover(s, "cancelarParte", parteId, { motivo }, actorId);
/** 10 lavandas ($45.000), 2 quillayes ($29.800) y 1 instalación ($85.000), con despacho a Pichilemu. */
const tresPartes = () =>
  pedir(estadoBase(), [
    { ofertaId: "of-lavanda", cantidad: 10 },
    { ofertaId: "of-quillay", cantidad: 2 },
    { ofertaId: "of-instalacion-riego", cantidad: 1, fechaServicio: "2026-12-10" },
  ]).estado;
const pedido1 = (s: EstadoV2) => s.entidades.pedidos[0];
const total = (s: EstadoV2) => totalPedido(pedido1(s), partesDePedido(s.entidades, "ped-1"));
const estado = (s: EstadoV2) => estadoPedido(pedido1(s), partesDePedido(s.entidades, "ped-1"));

describe("cancelar una parte no confirmada", () => {
  it("la descuenta del total, guarda el motivo y no toca las otras partes, el stock ni el despacho", () => {
    const antes = tresPartes();
    expect(total(antes)).toEqual({ partes: 159800, despacho: 0, total: 159800 });
    const r = cancelar(antes, parteDe(antes, "prov-riego").id);
    const s = r.estado;
    expect(parteDe(s, "prov-riego")).toMatchObject({ estado: "Cancelada", motivoCancelacion: "Ya no lo necesito", revision: 2 });
    expect(total(s)).toEqual({ partes: 74800, despacho: 0, total: 74800 });
    expect(parteDe(s, "prov-nativas")).toEqual(parteDe(antes, "prov-nativas"));
    expect(stockDe(s.entidades, "of-quillay")).toEqual(stockDe(antes.entidades, "of-quillay"));
    expect(s.eventos.at(-1)).toMatchObject({ tipo: "ParteCancelada", estadoAnterior: "Pendiente", estadoNuevo: "Cancelada", motivo: "Ya no lo necesito" });
    expect(problemasV2(s)).toEqual([]);
    expect(reconstruirPedido(s, "ped-1").every((x) => x.coincide)).toBe(true);
  });

  it("el pedido sigue su curso con las partes que quedan", () => {
    let s = tresPartes();
    s = cancelar(s, parteDe(s, "prov-riego").id).estado;
    expect(estado(s)).toBe("Enviado");
    for (const prov of ["prov-vivero", "prov-nativas"]) {
      s = mover(s, "confirmarParte", parteDe(s, prov).id).estado;
      s = mover(s, "marcarLista", parteDe(s, prov).id).estado;
      s = mover(s, "marcarEntregada", parteDe(s, prov).id, {}, "act-ventas").estado;
    }
    expect(estado(s)).toBe("Completo");
  });

  it("una parte confirmada o rechazada no se puede cancelar", () => {
    let s = tresPartes();
    s = mover(s, "confirmarParte", parteDe(s, "prov-nativas").id).estado;
    s = mover(s, "rechazarParte", parteDe(s, "prov-riego").id, { motivo: "Sin cupo" }).estado;
    for (const prov of ["prov-nativas", "prov-riego"]) {
      const r = cancelar(s, parteDe(s, prov).id);
      expect(r.resultado).toMatchObject({ ok: false, codigo: "transicion-invalida" });
      expect(r.estado).toBe(s);
    }
  });

  it("es final: el proveedor ya no la puede confirmar ni rechazar, y no se puede reasignar", () => {
    let s = tresPartes();
    s = cancelar(s, parteDe(s, "prov-nativas").id).estado;
    const parte = parteDe(s, "prov-nativas");
    expect(mover(s, "confirmarParte", parte.id).resultado).toMatchObject({ codigo: "transicion-invalida" });
    expect(mover(s, "rechazarParte", parte.id, { motivo: "x" }).resultado).toMatchObject({ codigo: "transicion-invalida" });
    const reemplazos = [{ lineaId: parte.lineas[0].id, ofertaId: "of-agave" }];
    expect(aplicarComando(s, cmd("proponerReasignacion", { entidad: "parte", id: parte.id }, "act-ventas", { reemplazos, motivo: "x" }, parte.revision)).resultado).toMatchObject({
      codigo: "transicion-invalida",
    });
  });

  it("exige motivo, que sea la clienta del pedido y la revisión actual", () => {
    const s = tresPartes();
    const parte = parteDe(s, "prov-nativas");
    expect(cancelar(s, parte.id, " ").resultado).toMatchObject({ codigo: "datos-invalidos" });
    for (const otro of ["act-cli-diego", "act-prov-nativas", "act-ventas"]) expect(cancelar(s, parte.id, "x", otro).resultado).toMatchObject({ codigo: "permiso" });
    const confirmada = mover(s, "confirmarParte", parte.id).estado;
    const vieja = cmd("cancelarParte", { entidad: "parte", id: parte.id }, CARLA, { motivo: "x" }, parte.revision);
    expect(aplicarComando(confirmada, vieja).resultado).toMatchObject({ codigo: "revision-desactualizada" });
  });

  it("la última parte que queda no se cancela sola: se cancela el pedido", () => {
    let s = pedir(estadoBase(), [{ ofertaId: "of-lavanda", cantidad: 1 }, { ofertaId: "of-quillay", cantidad: 1 }]).estado;
    s = cancelar(s, parteDe(s, "prov-nativas").id).estado;
    const r = cancelar(s, parteDe(s, "prov-vivero").id);
    expect(r.resultado).toMatchObject({ codigo: "transicion-invalida", mensaje: expect.stringContaining("cancelá el pedido completo") });
    expect(ok(s, cmd("cancelarPedido", { entidad: "pedido", id: "ped-1" }, CARLA, { motivo: "x" }, 1)).entidades.pedidos[0].cancelacion).not.toBeNull();
  });

  it("no suma venta ni cuenta como rechazo, y el panel sigue coincidiendo con el listado", () => {
    let s = tresPartes();
    s = cancelar(s, parteDe(s, "prov-nativas").id).estado;
    expect(resumenVentas(s.entidades, SIN_FILTRO)).toMatchObject({ ventaTotal: 0, partesPorEstado: { Cancelada: 1, Pendiente: 2 } });
    expect(metricasProveedores(s.entidades).find((m) => m.proveedorId === "prov-nativas")).toMatchObject({ respuestas: 0, tasaRechazo: null });
    expect(conciliarPanel(s.entidades, SIN_FILTRO).every((c) => c.coincide)).toBe(true);
  });

  it("una parte de los datos de ejemplo que cambia después se reconstruye por su estado", () => {
    const semilla = crearSemilla(AHORA);
    const parte = semilla.entidades.partes.find((p) => p.pedidoId === "ped-49" && p.proveedorId === "prov-nativas")!;
    const s = mover(semilla, "confirmarParte", parte.id).estado;
    expect(reconstruirPedido(s, "ped-49").find((r) => r.parteId === parte.id)).toMatchObject({ sinEventos: false, estadoEventos: "Confirmada", brutoEventos: null, coincide: true });
  });
});

describe("resumen para compartir", () => {
  it("lleva el estado general, cada parte con su proveedor y estado, y el total", () => {
    let s = tresPartes();
    s = mover(s, "confirmarParte", parteDe(s, "prov-vivero").id).estado;
    s = cancelar(s, parteDe(s, "prov-nativas").id).estado;
    expect(resumenPedido(s.entidades, pedido1(s)).split("\n")).toEqual([
      "*Raíz Local · Pedido N.º 1*",
      "Estado: En curso · Sin pagar",
      "",
      "*Vivero propio: Confirmada*",
      "- 10 × Lavanda (bolsa de 3 litros): $45.000 CLP",
      "",
      "*Productor de nativas del secano: Cancelada* (no se cobra)",
      "- 2 × Quillay (bolsa de 10 litros): $29.800 CLP",
      "",
      "*Técnico de riego: Pendiente*",
      "- 1 × Instalación de riego por goteo hasta 50 m² (instalación), 10/12/2026: $85.000 CLP",
      "",
      "Entrega: despacho a Pichilemu (Región de O'Higgins)",
      "Despacho: gratis",
      "*Total: $130.000 CLP*",
    ]);
  });

  it("no incluye dirección, correo ni RUT", () => {
    const s = tresPartes();
    const texto = resumenPedido(s.entidades, pedido1(s));
    const carla = s.entidades.clientes.find((c) => c.id === "cli-carla")!;
    for (const dato of ["Los Pinos", carla.email, carla.rut]) expect(texto).not.toContain(dato);
  });

  it("el enlace conserva el texto completo, con saltos de línea y símbolos", () => {
    const s = tresPartes();
    const texto = resumenPedido(s.entidades, pedido1(s));
    const url = new URL(enlaceWhatsApp(texto));
    expect(url.origin + url.pathname).toBe("https://wa.me/");
    expect(url.searchParams.get("text")).toBe(texto);
  });
});
