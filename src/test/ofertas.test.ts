import { describe, it, expect } from "vitest";
import { aplicarComando } from "@/dominio/comandos";
import { filtrarCatalogo, SIN_FILTROS } from "@/dominio/oferta";
import { problemasV2 } from "@/dominio/persistencia";
import { stockDe } from "@/dominio/reglas";
import type { EstadoV2 } from "@/dominio/tipos";
import { cmd, estadoBase, mover, ok, parteDe, pedir } from "./fixture";

const PRODUCTO = {
  proveedorId: "prov-nativas",
  nombre: "Boldo",
  categoria: "planta",
  unidad: "bolsa de 5 litros",
  plazoDias: 4,
  precio: 9900,
  disponible: 12,
  bajoConsumoAgua: true,
};
const crear = (datos: Record<string, unknown> = {}, actorId = "act-prov-nativas") =>
  cmd("crearOferta", { entidad: "oferta", id: "nueva" }, actorId, { ...PRODUCTO, ...datos }, null);
const pausar = (s: EstadoV2, id: string, pausada = true, actorId = "act-admin") =>
  cmd("cambiarPausaOferta", { entidad: "oferta", id }, actorId, { pausada }, s.entidades.ofertas.find((o) => o.id === id)!.revision);

describe("alta de ofertas", () => {
  it("un producto queda con precio versión 1, su stock inicial y se puede pedir con la comisión de su categoría", () => {
    const s = ok(estadoBase(), crear());
    const oferta = s.entidades.ofertas.at(-1)!;
    expect(oferta).toMatchObject({ id: "of-1", tipo: "producto", cupoSemanal: null, pausada: false, revision: 1 });
    expect(oferta.versiones).toMatchObject([{ version: 1, precio: 9900, actorId: "act-prov-nativas" }]);
    expect(stockDe(s.entidades, "of-1").disponible).toBe(12);
    expect(problemasV2(s)).toEqual([]);
    const pedido = pedir(s, [{ ofertaId: "of-1", cantidad: 2 }]).estado;
    expect(parteDe(pedido, "prov-nativas").lineas[0]).toMatchObject({ precioUnitario: 9900, comisionBps: 1800 });
  });

  it("un servicio queda con cupo semanal y sin ingreso de stock", () => {
    const base = estadoBase();
    const s = ok(base, crear({ proveedorId: "prov-riego", categoria: "servicio", disponible: 3 }, "act-prov-riego"));
    expect(s.entidades.ofertas.at(-1)).toMatchObject({ tipo: "servicio", cupoSemanal: 3 });
    expect(s.entidades.ingresosStock).toHaveLength(base.entidades.ingresosStock.length);
  });

  it.each([
    ["sin nombre", { nombre: " " }, "Falta el nombre"],
    ["sin categoría", { categoria: "" }, "Elegí la categoría"],
    ["sin unidad", { unidad: "" }, "Falta la unidad"],
    ["con precio cero", { precio: 0 }, "El precio"],
    ["con precio con decimales", { precio: 99.5 }, "El precio"],
    ["con plazo cero", { plazoDias: 0 }, "El plazo"],
    ["con stock vacío", { disponible: null }, "El stock"],
    ["con stock negativo", { disponible: -1 }, "El stock"],
    ["con cupo vacío", { categoria: "servicio", disponible: null }, "El cupo"],
  ])("%s se rechaza sin cambiar nada", (_n, datos, pista) => {
    const s = estadoBase();
    const r = aplicarComando(s, crear(datos));
    expect(r.resultado).toMatchObject({ ok: false, codigo: "datos-invalidos", mensaje: expect.stringContaining(pista) });
    expect(r.estado).toBe(s);
  });

  it("un proveedor no puede cargar ofertas de otro; Administración sí", () => {
    const s = estadoBase();
    expect(aplicarComando(s, crear({}, "act-prov-riego")).resultado).toMatchObject({ codigo: "permiso" });
    expect(aplicarComando(s, crear({}, "act-ventas")).resultado).toMatchObject({ codigo: "permiso" });
    expect(aplicarComando(s, crear({}, "act-admin")).resultado.ok).toBe(true);
  });
});

describe("pausa de ofertas", () => {
  it("una oferta pausada no se puede pedir; al reactivarla, sí", () => {
    const base = estadoBase();
    const pausada = ok(base, pausar(base, "of-lavanda"));
    const r = pedir(pausada, [{ ofertaId: "of-lavanda", cantidad: 1 }]);
    expect(r.resultado).toMatchObject({ ok: false, codigo: "oferta-pausada" });
    expect(r.estado).toBe(pausada);
    const activa = ok(pausada, pausar(pausada, "of-lavanda", false));
    expect(pedir(activa, [{ ofertaId: "of-lavanda", cantidad: 1 }]).resultado.ok).toBe(true);
  });

  it("no cambia lo ya pedido: la parte conserva su precio y se puede confirmar", () => {
    let s = pedir(estadoBase(), [{ ofertaId: "of-quillay", cantidad: 2 }]).estado;
    const antes = structuredClone(parteDe(s, "prov-nativas"));
    s = ok(s, pausar(s, "of-quillay"));
    expect(parteDe(s, "prov-nativas")).toEqual(antes);
    expect(mover(s, "confirmarParte", antes.id).resultado.ok).toBe(true);
  });

  it("no sirve como reemplazo al reasignar", () => {
    let s = pedir(estadoBase(), [{ ofertaId: "of-quillay", cantidad: 2 }]).estado;
    s = mover(s, "rechazarParte", parteDe(s, "prov-nativas").id, { motivo: "Sin plantas" }).estado;
    s = ok(s, pausar(s, "of-agave"));
    const parte = parteDe(s, "prov-nativas");
    const reemplazos = [{ lineaId: parte.lineas[0].id, ofertaId: "of-agave" }];
    const r = aplicarComando(s, cmd("proponerReasignacion", { entidad: "parte", id: parte.id }, "act-ventas", { reemplazos, motivo: "Otra planta" }, parte.revision));
    expect(r.resultado).toMatchObject({ ok: false, codigo: "oferta-pausada" });
  });

  it("una propuesta enviada antes de la pausa se puede aceptar", () => {
    let s = pedir(estadoBase(), [{ ofertaId: "of-quillay", cantidad: 2 }]).estado;
    s = mover(s, "rechazarParte", parteDe(s, "prov-nativas").id, { motivo: "Sin plantas" }).estado;
    const parte = parteDe(s, "prov-nativas");
    const reemplazos = [{ lineaId: parte.lineas[0].id, ofertaId: "of-agave" }];
    s = ok(s, cmd("proponerReasignacion", { entidad: "parte", id: parte.id }, "act-ventas", { reemplazos, motivo: "Otra planta" }, parte.revision));
    s = ok(s, pausar(s, "of-agave"));
    s = ok(s, cmd("decidirPropuesta", { entidad: "propuesta", id: "prop-1" }, "act-cli-carla", { decision: "Aceptada" }, null));
    expect(parteDe(s, "prov-suculentas")).toMatchObject({ estado: "Pendiente", version: 2 });
  });

  it("rechaza otro proveedor, una revisión vieja y pausar dos veces", () => {
    const base = estadoBase();
    expect(aplicarComando(base, pausar(base, "of-quillay", true, "act-prov-riego")).resultado).toMatchObject({ codigo: "permiso" });
    const s = ok(base, pausar(base, "of-quillay", true, "act-prov-nativas"));
    expect(aplicarComando(s, pausar(base, "of-quillay", false)).resultado).toMatchObject({ codigo: "revision-desactualizada" });
    expect(aplicarComando(s, pausar(s, "of-quillay")).resultado).toMatchObject({ codigo: "datos-invalidos" });
  });
});

describe("buscador y filtros del catálogo", () => {
  const { entidades } = estadoBase();
  const nombres = (f: Partial<typeof SIN_FILTROS>) => filtrarCatalogo(entidades, { ...SIN_FILTROS, ...f }).map((o) => o.id);

  it("sin filtros muestra las 14 ofertas, menos las pausadas", () => {
    expect(nombres({})).toHaveLength(14);
    const s = estadoBase();
    expect(filtrarCatalogo(ok(s, pausar(s, "of-lavanda")).entidades, SIN_FILTROS)).toHaveLength(13);
  });

  it("busca sin distinguir mayúsculas ni tildes, también por proveedor", () => {
    expect(nombres({ texto: "  GRAMINEA " })).toContain("of-graminea");
    expect(nombres({ texto: "coligue" })).toEqual(["of-cerco"]);
    expect(nombres({ texto: "tecnico de riego" })).toEqual(["of-kit-riego", "of-instalacion-riego"]);
    expect(nombres({ texto: "riego goteo" })).toEqual(["of-kit-riego", "of-instalacion-riego"]);
    expect(nombres({ texto: "palmera" })).toEqual([]);
  });

  it("combina categoría, proveedor y bajo consumo de agua", () => {
    expect(nombres({ proveedorId: "prov-riego", categoria: "insumo" })).toEqual(["of-kit-riego"]);
    expect(nombres({ bajoConsumoAgua: true })).toHaveLength(11);
    expect(nombres({ bajoConsumoAgua: true, categoria: "servicio" })).toEqual(["of-instalacion-riego"]);
    expect(nombres({ bajoConsumoAgua: true, proveedorId: "prov-cercos" })).toEqual([]);
  });
});
