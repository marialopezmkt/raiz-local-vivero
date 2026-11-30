import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { HashRouter } from "react-router-dom";
import App from "@/App";
import { TiendaProvider } from "@/estado/Tienda";

describe("Inicio", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("muestra el selector de rol y aclara que es acceso local sin verificación", () => {
    render(
      <TiendaProvider>
        <HashRouter>
          <App />
        </HashRouter>
      </TiendaProvider>,
    );
    expect(screen.getByRole("heading", { name: /con qué rol entrás/i })).toBeInTheDocument();
    expect(screen.getAllByText(/acceso local sin verificación de identidad/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Carla Fuentes/ })).toBeInTheDocument();
    expect(localStorage.getItem("raiz-local-vivero")).not.toBeNull();
  });
});
