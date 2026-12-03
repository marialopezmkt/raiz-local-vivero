import { useNavigate } from "react-router-dom";
import { Ficha } from "@/componentes/ui";
import { NOMBRE_ROL } from "@/componentes/Layout";
import { useDatos, useTienda } from "@/estado/Tienda";
import type { Actor, Rol } from "@/dominio/tipos";

const DESCRIPCION: Record<Rol, string> = {
  cliente: "Navegá el catálogo, armá tu pedido y seguí cada parte.",
  proveedor: "Confirmá o rechazá tus partes y marcalas Listas o Realizadas.",
  ventas: "Revisá pedidos, reasigná partes rechazadas y marcá pagos y entregas.",
  admin: "Todo lo de Ventas y proveedores, más comisiones, liquidaciones, métricas e historial.",
};

const DESTINO: Record<Rol, string> = {
  cliente: "/catalogo",
  proveedor: "/proveedor/partes",
  ventas: "/ventas/pedidos",
  admin: "/admin/metricas",
};

const ROLES: Rol[] = ["cliente", "proveedor", "ventas", "admin"];
/** Los clientes son 18: se ven los primeros y el resto queda plegado. */
const CLIENTES_A_LA_VISTA = 5;

export function Inicio() {
  const { elegirActor, actor } = useTienda();
  const { entidades } = useDatos();
  const navegar = useNavigate();

  const entrar = (a: Actor) => {
    elegirActor(a.id);
    navegar(DESTINO[a.rol]);
  };

  const boton = (a: Actor) => (
    <li key={a.id}>
      <button
        type="button"
        onClick={() => entrar(a)}
        aria-pressed={actor?.id === a.id}
        className={`flex min-h-11 w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm font-semibold ${
          actor?.id === a.id ? "border-salvia bg-salvia/15 text-monte" : "border-monte/20 bg-white hover:border-salvia"
        }`}
      >
        <span>{a.nombre}</span>
        <span aria-hidden="true">→</span>
      </button>
    </li>
  );

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-3xl font-semibold sm:text-4xl">Tu jardín seco, en un solo pedido</h1>
        <p className="mt-2 max-w-2xl text-piedra">
          Plantas del vivero, de productores asociados y trabajos de instaladores externos. Cada proveedor confirma su parte y el vivero liquida a fin de mes.
        </p>
      </header>

      <div role="note" className="mb-6 rounded-lg border border-ocre bg-ocre/15 p-4 text-sm">
        <p className="font-semibold">Acceso local sin verificación de identidad</p>
        <p className="mt-1">
          No hay contraseñas: elegí con qué rol entrar. Es una demo con datos sintéticos que se guardan solo en este navegador; cualquiera que lo use puede entrar con cualquier rol.
        </p>
      </div>

      <h2 className="mb-3 text-xl font-semibold">¿Con qué rol entrás?</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {ROLES.map((rol) => {
          const actores = entidades.actores.filter((a) => a.rol === rol);
          const aLaVista = rol === "cliente" ? CLIENTES_A_LA_VISTA : actores.length;
          const resto = actores.slice(aLaVista);
          return (
            <Ficha key={rol}>
              <h3 className="text-lg font-semibold">{NOMBRE_ROL[rol]}</h3>
              <p className="mt-1 text-sm text-piedra">{DESCRIPCION[rol]}</p>
              <ul className="mt-3 flex flex-col gap-2">{actores.slice(0, aLaVista).map(boton)}</ul>
              {resto.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer py-3 text-sm font-semibold text-monte">Ver los otros {resto.length} clientes</summary>
                  <ul className="mt-2 flex flex-col gap-2">{resto.map(boton)}</ul>
                </details>
              )}
            </Ficha>
          );
        })}
      </div>
    </div>
  );
}
