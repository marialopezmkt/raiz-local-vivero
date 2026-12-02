import { describe, it, expect } from "vitest";
import { aplicarComando } from "@/dominio/comandos";
import { problemasV2 } from "@/dominio/persistencia";
import { cmd, estadoBase, ok, parteDe, pedir } from "./fixture";

const NUEVO = { nombre: "Áridos del valle", rut: "15.234.567-4", rubro: "insumo", email: "aridos@example.com", comuna: "Navidad" };
const crear = (datos: Record<string, unknown> = {}, actorId = "act-admin") =>
  cmd("crearProveedor", { entidad: "proveedor", id: "nuevo" }, actorId, { ...NUEVO, ...datos }, null);
const editar = (id: string, datos: Record<string, unknown>, revision: number, actorId = "act-admin") =>
  cmd("editarProveedor", { entidad: "proveedor", id }, actorId, datos, revision);

describe("alta de proveedores", () => {
  it("agrega el proveedor con su persona de prueba y deja un estado válido", () => {
    const s = ok(estadoBase(), crear({ nombre: "  Áridos del valle  " }));
    expect(s.entidades.proveedores.at(-1)).toEqual({ id: "prov-1", esPropio: false, ...NUEVO, revision: 1 });
    expect(s.entidades.actores.at(-1)).toEqual({ id: "act-prov-1", nombre: "Áridos del valle", rol: "proveedor", proveedorId: "prov-1" });
    expect(s.eventos.at(-1)).toMatchObject({ tipo: "ProveedorCreado", entidad: { id: "prov-1" } });
    expect(problemasV2(s)).toEqual([]);
  });

  it.each([
    ["sin nombre", { nombre: "  " }, "Falta el nombre comercial."],
    ["con RUT mal escrito", { rut: "15234567-4" }, "formato 12.345.678-5"],
    ["con dígito verificador que no corresponde", { rut: "15.234.567-5" }, "dígito verificador del RUT 15.234.567-5 no corresponde"],
    ["con el RUT de otro proveedor", { rut: "77.444.555-2" }, "ya es de Técnico de riego"],
    ["con un rubro que no existe", { rubro: "toString" }, "Elegí el rubro."],
    ["con correo sin arroba", { email: "aridos.example.com" }, "El correo no es válido"],
    ["con correo sin dominio completo", { email: "aridos@example" }, "El correo no es válido"],
    ["sin comuna", { comuna: "" }, "Falta la comuna."],
  ])("%s se rechaza sin cambiar nada", (_n, datos, pista) => {
    const s = estadoBase();
    const r = aplicarComando(s, crear(datos));
    expect(r.resultado).toMatchObject({ ok: false, codigo: "datos-invalidos", mensaje: expect.stringContaining(pista) });
    expect(r.estado).toBe(s);
  });

  it("solo Administración agrega y edita", () => {
    const s = estadoBase();
    for (const actor of ["act-ventas", "act-prov-riego", "act-cli-carla"]) {
      expect(aplicarComando(s, crear({}, actor)).resultado).toMatchObject({ ok: false, codigo: "permiso" });
      expect(aplicarComando(s, editar("prov-riego", NUEVO, 1, actor)).resultado).toMatchObject({ ok: false, codigo: "permiso" });
    }
  });
});

describe("edición de proveedores", () => {
  const riego = { nombre: "Técnico de riego", rut: "77.444.555-2", rubro: "servicio", email: "riego@example.com", comuna: "Santa Cruz" };

  it("cambia los datos, conserva su propio RUT y registra el antes y el después", () => {
    const s = ok(estadoBase(), editar("prov-riego", { ...riego, nombre: "Riego del secano", comuna: "Navidad" }, 1));
    expect(s.entidades.proveedores.find((p) => p.id === "prov-riego")).toMatchObject({ nombre: "Riego del secano", rut: riego.rut, comuna: "Navidad", revision: 2 });
    expect(s.entidades.actores.find((a) => a.id === "act-prov-riego")!.nombre).toBe("Riego del secano");
    expect(s.eventos.at(-1)).toMatchObject({
      estadoAnterior: "Nombre: Técnico de riego · Comuna: Santa Cruz",
      estadoNuevo: "Nombre: Riego del secano · Comuna: Navidad",
    });
  });

  it("cambiar el rubro no toca la comisión de lo aceptado ni la de pedidos nuevos: sale de cada oferta", () => {
    const lineas = [{ ofertaId: "of-kit-riego", cantidad: 1 }];
    let s = pedir(estadoBase(), lineas).estado;
    const antes = structuredClone(parteDe(s, "prov-riego"));
    s = ok(s, editar("prov-riego", { ...riego, rubro: "planta" }, 1));
    expect(parteDe(s, "prov-riego", 1)).toEqual(antes);
    s = pedir(s, lineas).estado;
    expect(parteDe(s, "prov-riego", 2).lineas[0].comisionBps).toBe(1200);
  });

  it("rechaza un RUT de otro proveedor, una revisión vieja y una edición sin cambios", () => {
    const s = estadoBase();
    const probar = (datos: Record<string, unknown>, revision: number) => aplicarComando(s, editar("prov-riego", { ...riego, ...datos }, revision)).resultado;
    expect(probar({ rut: "76.555.666-K" }, 1)).toMatchObject({ codigo: "datos-invalidos", mensaje: expect.stringContaining("ya es de Cuadrilla") });
    expect(probar({ comuna: "Navidad" }, 0)).toMatchObject({ codigo: "revision-desactualizada" });
    expect(probar({}, 1)).toMatchObject({ codigo: "datos-invalidos", mensaje: "No cambiaste ningún dato." });
  });
});
