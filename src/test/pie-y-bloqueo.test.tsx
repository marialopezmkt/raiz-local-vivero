import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HashRouter } from "react-router-dom";
import App from "@/App";
import { CLAVE_APP, cargar, crearAdaptadorLocal, ejecutar } from "@/dominio/persistencia";
import { crearSemilla } from "@/dominio/semilla";
import { TiendaProvider } from "@/estado/Tienda";
import { AHORA, cmd } from "./fixture";

const abrir = () =>
  render(
    <TiendaProvider>
      <HashRouter>
        <App />
      </HashRouter>
    </TiendaProvider>,
  );
const elegirCopia = (texto: string) =>
  fireEvent.change(screen.getByLabelText("Restaurar una copia…"), { target: { files: [new File([texto], "copia.json", { type: "application/json" })] } });

describe("copia en el pie de página", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "#/";
  });

  it("una copia válida se revisa primero y recién se guarda al confirmar; solo toca la clave de la app", async () => {
    localStorage.setItem("otra-app", "no tocar");
    abrir();
    const antes = localStorage.getItem(CLAVE_APP);
    const copia = { ...crearSemilla(AHORA), revision: 900 };
    elegirCopia(JSON.stringify(copia));
    const confirmar = await screen.findByRole("button", { name: "Sí, restaurar" });
    expect(screen.getByText(/Formato v2, revisión 900/)).toBeInTheDocument();
    expect(localStorage.getItem(CLAVE_APP)).toBe(antes);
    fireEvent.click(confirmar);
    expect(await screen.findByText(/Se restauró «copia.json»/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(CLAVE_APP)!).revision).toBe(900);
    expect(localStorage.getItem("otra-app")).toBe("no tocar");
    // El aviso no queda en las demás pantallas.
    fireEvent.click(screen.getByRole("button", { name: /Carla Fuentes/ }));
    expect(screen.getByRole("heading", { name: "Catálogo" })).toBeInTheDocument();
    expect(screen.queryByText(/Se restauró «copia.json»/)).toBeNull();
  });

  it("una copia cortada se rechaza con el motivo, sin ofrecer restaurarla", async () => {
    abrir();
    const antes = localStorage.getItem(CLAVE_APP);
    elegirCopia(antes!.slice(0, 5000));
    expect(await screen.findByText(/Esta copia no se puede restaurar. No se cambió nada/)).toBeInTheDocument();
    expect(screen.getByText(/truncado o no es JSON válido/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sí, restaurar" })).toBeNull();
    expect(localStorage.getItem(CLAVE_APP)).toBe(antes);
  });
});

describe("el navegador bloquea localStorage", () => {
  const bloquear = (): Storage => {
    throw new DOMException("Access is denied for this document.", "SecurityError");
  };
  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = "#/";
  });

  it("la app abre igual y lo avisa", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(bloquear);
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(bloquear);
    abrir();
    expect(screen.getByRole("alert")).toHaveTextContent("Este navegador no deja guardar datos: localStorage está bloqueado o lleno.");
    fireEvent.click(screen.getByRole("button", { name: /Carla Fuentes/ }));
    expect(screen.getByRole("heading", { name: "Catálogo" })).toBeInTheDocument();
  });

  it("una operación falla sin cambiar nada", () => {
    const adaptador = crearAdaptadorLocal(bloquear);
    const carga = cargar(adaptador, () => crearSemilla(AHORA));
    if (carga.tipo === "danado") throw new Error("No debería estar dañado");
    expect(carga.error).toContain("No se pudo guardar");
    const pedido = carga.estado.entidades.pedidos.find((p) => !p.pago && !p.cancelacion)!;
    const r = ejecutar(carga.estado, cmd("marcarPagado", { entidad: "pedido", id: pedido.id }, "act-ventas", {}, pedido.revision), adaptador);
    expect(r.resultado).toMatchObject({ ok: false, codigo: "guardado-fallido" });
    expect(r.estado).toBe(carga.estado);
  });
});
