import { describe, it, expect } from "vitest";
import { ACTORES, CONFIGURACION_INICIAL, OFERTAS, PROVEEDORES, STOCK_INICIAL } from "@/dominio/catalogo";
import { TRANSICIONES } from "@/dominio/transiciones";

describe("catálogo del encargo", () => {
  it("tiene los 6 proveedores y las 14 ofertas, con proveedores existentes", () => {
    expect(PROVEEDORES).toHaveLength(6);
    expect(OFERTAS).toHaveLength(14);
    const ids = new Set(PROVEEDORES.map((p) => p.id));
    for (const o of OFERTAS) expect(ids.has(o.proveedorId)).toBe(true);
    expect(new Set(OFERTAS.map((o) => o.id)).size).toBe(14);
  });

  it("solo el vivero propio está exento de comisión", () => {
    expect(PROVEEDORES.filter((p) => p.esPropio).map((p) => p.id)).toEqual(["prov-vivero"]);
  });

  it("respeta precios, stock y cupos del encargo", () => {
    const precio = (id: string) => OFERTAS.find((o) => o.id === id)!.versiones.at(-1)!.precio;
    expect(precio("of-lavanda")).toBe(4500);
    expect(precio("of-quillay")).toBe(14900);
    expect(precio("of-instalacion-riego")).toBe(85000);
    expect(STOCK_INICIAL["of-quillay"]).toBe(25);
    const cupos = Object.fromEntries(OFERTAS.filter((o) => o.tipo === "servicio").map((o) => [o.id, o.cupoSemanal]));
    expect(cupos).toEqual({ "of-instalacion-riego": 6, "of-cerco": 40, "of-camino": 60, "of-asesoria": 8 });
    for (const o of OFERTAS.filter((o) => o.tipo === "producto")) expect(STOCK_INICIAL[o.id]).toBeGreaterThan(0);
  });

  it("tiene las comisiones y el despacho del encargo", () => {
    expect(CONFIGURACION_INICIAL.comisionesBps).toEqual({ planta: 1800, insumo: 1200, servicio: 1500 });
    expect(CONFIGURACION_INICIAL.despacho.umbralGratis).toBe(100000);
    expect(CONFIGURACION_INICIAL.despacho.costoPorRegion).toEqual({ ohiggins: 8000, metropolitana: 15000, resto: 25000 });
    expect(CONFIGURACION_INICIAL.anticipacionServicioDias).toBe(5);
  });

  it("tiene dos actores de Administración distintos para crear y revisar", () => {
    expect(ACTORES.filter((a) => a.rol === "admin")).toHaveLength(2);
  });

  it("no repite transiciones", () => {
    const claves = TRANSICIONES.map((t) => `${t.desde}>${t.hacia}`);
    expect(new Set(claves).size).toBe(claves.length);
  });
});
