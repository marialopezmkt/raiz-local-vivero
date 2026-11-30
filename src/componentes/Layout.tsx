import type { ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useTienda } from "@/estado/Tienda";
import type { Rol } from "@/dominio/tipos";

export const NOMBRE_ROL: Record<Rol, string> = {
  cliente: "Cliente",
  proveedor: "Proveedor",
  ventas: "Ventas",
  admin: "Administración",
};

interface Item {
  a: string;
  texto: string;
}

function menuPara(rol: Rol, enCarrito: number): Item[] {
  switch (rol) {
    case "cliente":
      return [
        { a: "/catalogo", texto: "Catálogo" },
        { a: "/carrito", texto: enCarrito ? `Carrito (${enCarrito})` : "Carrito" },
        { a: "/mis-pedidos", texto: "Mis pedidos" },
      ];
    case "proveedor":
      return [
        { a: "/proveedor/partes", texto: "Mis partes" },
        { a: "/proveedor/ofertas", texto: "Mis ofertas" },
      ];
    case "ventas":
      return [{ a: "/ventas/pedidos", texto: "Pedidos" }];
    case "admin":
      return [
        { a: "/admin/metricas", texto: "Métricas" },
        { a: "/ventas/pedidos", texto: "Pedidos" },
        { a: "/proveedor/partes", texto: "Partes" },
        { a: "/proveedor/ofertas", texto: "Ofertas" },
        { a: "/admin/liquidaciones", texto: "Liquidaciones" },
        { a: "/admin/proveedores", texto: "Proveedores" },
        { a: "/admin/comisiones", texto: "Comisiones" },
        { a: "/admin/historial", texto: "Historial" },
        { a: "/admin/respaldo", texto: "Respaldo" },
      ];
  }
}

export function Layout() {
  const { actor, carrito, falloSimulado, simularFallo, carga } = useTienda();
  const menu = actor ? menuPara(actor.rol, carrito.length) : [];
  const errorAlAbrir = carga.tipo !== "danado" ? carga.error : null;
  return (
    <div className="flex min-h-svh flex-col">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded focus:bg-white focus:p-2">
        Ir al contenido
      </a>
      <header className="bg-monte text-arena">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <Link to="/" className="font-titulo text-xl leading-tight text-arena">
            Raíz Local <span className="block text-xs font-normal text-arena/80 sm:inline sm:text-sm">vivero y paisajismo</span>
          </Link>
          {actor && (
            <div className="flex items-center gap-3 text-sm">
              <span>
                <span className="font-semibold">{actor.nombre}</span>
                <span className="text-arena/80"> · {NOMBRE_ROL[actor.rol]}</span>
              </span>
              <Link to="/" className="rounded border border-arena/50 px-2 py-1 text-xs hover:bg-arena/10">
                Cambiar rol
              </Link>
            </div>
          )}
        </div>
        {menu.length > 0 && (
          <nav aria-label="Secciones" className="border-t border-arena/15">
            <ul className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 py-1">
              {menu.map((m) => (
                <li key={m.a}>
                  <NavLink
                    to={m.a}
                    className={({ isActive }) =>
                      `inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold whitespace-nowrap ${isActive ? "bg-arena text-monte" : "text-arena hover:bg-arena/10"}`
                    }
                  >
                    {m.texto}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      {falloSimulado && (
        <div role="status" className="border-b border-terracota bg-terracota/15 px-4 py-2 text-sm">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <p>
              <strong className="text-ladrillo">Herramienta de prueba activa:</strong> el próximo guardado va a fallar a propósito.
            </p>
            <button type="button" onClick={() => simularFallo(false)} className="min-h-11 rounded-md border border-terracota bg-white px-3 text-sm font-semibold text-ladrillo">
              Desactivar
            </button>
          </div>
        </div>
      )}
      {errorAlAbrir && (
        <div role="alert" className="border-b border-terracota bg-terracota/15 px-4 py-2 text-sm">
          <p className="mx-auto max-w-5xl">
            <strong className="text-ladrillo">Los datos de ejemplo no se pudieron guardar en este navegador.</strong> Podés usar la app, pero lo que hagas puede no quedar guardado. {errorAlAbrir}
          </p>
        </div>
      )}
      <main id="contenido" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <Outlet />
      </main>
      <footer className="border-t border-monte/10 px-4 py-4 text-center text-xs text-piedra">
        Demo con datos sintéticos guardados solo en este navegador. Acceso local sin verificación de identidad.
      </footer>
    </div>
  );
}

/** Muestra el contenido solo si el rol elegido puede verlo. */
export function SoloPara({ roles, children }: { roles: Rol[]; children: ReactNode }) {
  const { actor } = useTienda();
  if (!actor || !roles.includes(actor.rol)) {
    return (
      <div className="rounded-xl border border-dashed border-monte/30 bg-white/60 p-6 text-center">
        <p className="font-titulo text-lg text-monte">Esta pantalla es para {roles.map((r) => NOMBRE_ROL[r]).join(" o ")}.</p>
        <p className="mt-2 text-sm text-piedra">
          <Link to="/" className="text-monte underline">
            Elegí un rol en el inicio
          </Link>{" "}
          para entrar.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}
