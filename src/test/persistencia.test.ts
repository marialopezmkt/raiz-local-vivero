import { describe, it, expect } from "vitest";
import { CLAVE_APP, cargar, crearAdaptadorMemoria, ejecutar, interpretar, restaurar } from "@/dominio/persistencia";
import { crearSemilla } from "@/dominio/semilla";
import type { Comando, EstadoV2 } from "@/dominio/tipos";
import { AHORA, cmd } from "./fixture";

const semilla = crearSemilla(AHORA);
const texto = JSON.stringify(semilla);

function pedidoDeLavanda(): Comando {
  return cmd(
    "crearPedido",
    { entidad: "pedido", id: "nuevo" },
    "act-cli-carla",
    { clienteId: "cli-carla", lineas: [{ ofertaId: "of-lavanda", cantidad: 3, fechaServicio: null }], entrega: { modo: "retiro", sedeId: "sede-costa" } },
    null,
  );
}

describe("carga inicial", () => {
  it("si no existe la clave carga la semilla y la guarda; después no la vuelve a cargar", () => {
    const a = crearAdaptadorMemoria();
    let llamadas = 0;
    const fabrica = () => {
      llamadas += 1;
      return semilla;
    };
    const primera = cargar(a, fabrica);
    expect(primera.tipo).toBe("semilla");
    expect(a.escrituras).toBe(1);
    const segunda = cargar(a, fabrica);
    expect(segunda).toMatchObject({ tipo: "guardado", migrado: false });
    expect(llamadas).toBe(1);
  });

  it("si lo guardado está dañado no lo pisa ni recarga la semilla", () => {
    const a = crearAdaptadorMemoria({ [CLAVE_APP]: texto.slice(0, 500) });
    const r = cargar(a, () => semilla);
    expect(r).toMatchObject({ tipo: "danado", problemas: ["El contenido está truncado o no es JSON válido."] });
    expect(a.escrituras).toBe(0);
    expect(a.datos.get(CLAVE_APP)).toBe(texto.slice(0, 500));
  });
});

describe("criterio 13: fallo real del adaptador de guardado", () => {
  it("si guardar falla, el estado queda intacto y reintentar con el mismo id guarda una sola operación", () => {
    const a = crearAdaptadorMemoria({ [CLAVE_APP]: texto });
    const c = pedidoDeLavanda();
    a.fallar(1);
    const fallo = ejecutar(semilla, c, a);
    expect(fallo.resultado).toMatchObject({ ok: false, codigo: "guardado-fallido" });
    expect(fallo.error).toContain("No se perdió nada");
    expect(fallo.estado).toBe(semilla);
    expect(a.datos.get(CLAVE_APP)).toBe(texto);

    const reintento = ejecutar(semilla, c, a);
    expect(reintento.resultado).toMatchObject({ ok: true });
    expect(a.escrituras).toBe(1);
    expect(reintento.estado.entidades.pedidos).toHaveLength(51);

    const doble = ejecutar(reintento.estado, c, a);
    expect(doble.repetido).toBe(true);
    expect(a.escrituras).toBe(1);
    expect(doble.estado.entidades.pedidos).toHaveLength(51);
  });

  it("si otra pestaña guardó después, se trabaja sobre lo último guardado y la revisión vieja da conflicto", () => {
    const a = crearAdaptadorMemoria({ [CLAVE_APP]: texto });
    const cancelados = new Set(semilla.entidades.pedidos.filter((p) => p.cancelacion).map((p) => p.id));
    const parte = semilla.entidades.partes.find((p) => p.estado === "Pendiente" && !cancelados.has(p.pedidoId))!;
    // Otra pestaña confirma la parte.
    const otra = ejecutar(semilla, cmd("confirmarParte", { entidad: "parte", id: parte.id }, `act-${parte.proveedorId}`, {}, parte.revision), a);
    expect(otra.resultado.ok).toBe(true);
    // Esta pestaña todavía tiene la semilla en memoria e intenta rechazarla con la revisión vieja.
    const esta = ejecutar(semilla, cmd("rechazarParte", { entidad: "parte", id: parte.id }, `act-${parte.proveedorId}`, { motivo: "x" }, parte.revision), a);
    expect(esta.resultado).toMatchObject({ ok: false, codigo: "revision-desactualizada" });
    expect(esta.estado.revision).toBe(otra.estado.revision);
  });
});

describe("restauración hecha en otra pestaña", () => {
  it("si lo guardado tiene otra revisión (aunque sea menor), se trabaja sobre lo guardado", () => {
    const restaurada = interpretar(JSON.stringify({ schemaVersion: 1, entidades: semilla.entidades }));
    if (!restaurada.ok) throw new Error("copia v1 inválida");
    const a = crearAdaptadorMemoria({ [CLAVE_APP]: JSON.stringify(restaurada.estado) });
    const r = ejecutar(semilla, pedidoDeLavanda(), a);
    expect(r.resultado.ok).toBe(true);
    expect(r.estado.revision).toBe(2);
    expect(r.estado.comandos).toHaveLength(1);
  });
});

describe("criterio 13: migración v1 → v2 y copias inválidas", () => {
  it("una copia v1 válida migra conservando ids y cantidades", () => {
    const v1 = { schemaVersion: 1, entidades: semilla.entidades };
    const r = interpretar(JSON.stringify(v1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migrado).toBe(true);
    expect(r.estado).toMatchObject({ schemaVersion: 2, revision: 1, eventos: [], comandos: [] });
    expect(r.estado.entidades).toEqual(semilla.entidades);
  });

  it("al cargar una v1 guarda la versión migrada recién después de validarla", () => {
    const a = crearAdaptadorMemoria({ [CLAVE_APP]: JSON.stringify({ schemaVersion: 1, entidades: semilla.entidades }) });
    const r = cargar(a, () => {
      throw new Error("No debería recargar la semilla");
    });
    expect(r).toMatchObject({ tipo: "guardado", migrado: true });
    expect(JSON.parse(a.datos.get(CLAVE_APP)!).schemaVersion).toBe(2);
  });

  const conPedidoInexistente = (): EstadoV2 => {
    const copia = structuredClone(semilla);
    copia.entidades.partes[0].pedidoId = "ped-999";
    return copia;
  };
  const conRut = (lista: "proveedores" | "clientes", rut: string): EstadoV2 => {
    const copia = structuredClone(semilla);
    copia.entidades[lista][0].rut = rut;
    return copia;
  };

  it.each([
    ["truncada", texto.slice(0, texto.length - 40), "truncado"],
    ["con referencia inexistente", JSON.stringify(conPedidoInexistente()), "ped-999"],
    ["v1 con referencia inexistente", JSON.stringify({ schemaVersion: 1, entidades: conPedidoInexistente().entidades }), "ped-999"],
    ["con ids duplicados", JSON.stringify({ ...semilla, entidades: { ...semilla.entidades, pedidos: [...semilla.entidades.pedidos, semilla.entidades.pedidos[0]] } }), "duplicado"],
    ["con el RUT de un proveedor inválido", JSON.stringify(conRut("proveedores", "76.111.222-9")), "El proveedor prov-vivero tiene un RUT inválido: «76.111.222-9»."],
    ["con el RUT de un cliente inválido", JSON.stringify(conRut("clientes", "15234567-4")), "El cliente cli-carla tiene un RUT inválido: «15234567-4»."],
    ["con dos proveedores con el mismo RUT", JSON.stringify(conRut("proveedores", "77.222.333-1")), "El RUT 77.222.333-1 ya es de Vivero propio."],
    ["de formato desconocido", JSON.stringify({ ...semilla, schemaVersion: 7 }), "Formato desconocido"],
  ])("una copia %s se rechaza entera y no toca el estado", (_n, contenido, pista) => {
    const a = crearAdaptadorMemoria({ [CLAVE_APP]: texto });
    const r = restaurar(a, contenido);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problemas.join(" ")).toContain(pista);
    expect(a.datos.get(CLAVE_APP)).toBe(texto);
    expect(a.escrituras).toBe(0);
  });

  it.each([1, 2])("una copia v%i de antes de tener los campos nuevos de proveedores y ofertas se completa sin tocar el resto", (schemaVersion) => {
    const vieja = structuredClone({ ...semilla, schemaVersion });
    for (const p of vieja.entidades.proveedores as unknown as Record<string, unknown>[]) {
      delete p.rubro;
      delete p.comuna;
      delete p.revision;
    }
    for (const o of vieja.entidades.ofertas as unknown as Record<string, unknown>[]) {
      delete o.pausada;
      delete o.bajoConsumoAgua;
    }
    const r = interpretar(JSON.stringify(vieja));
    expect(r.ok && r.estado.entidades).toEqual(semilla.entidades);
  });

  it("restaurar una copia válida solo escribe la clave de esta app", () => {
    const a = crearAdaptadorMemoria({ "otra-app": "no tocar" });
    const r = restaurar(a, texto);
    expect(r.ok).toBe(true);
    expect([...a.datos.keys()].sort()).toEqual(["otra-app", CLAVE_APP]);
    expect(a.datos.get("otra-app")).toBe("no tocar");
  });
});
