import { useState } from "react";
import { NOMBRE_CATEGORIA } from "@/dominio/catalogo";
import { precioVigente } from "@/dominio/reglas";
import { relojSistema } from "@/dominio/reloj";
import type { Categoria, Oferta } from "@/dominio/tipos";
import { Boton, EnlaceBoton, Ficha, Monto, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { disponibilidad, esPropio, nombreProveedor } from "@/estado/consultas";
import { useDatos, useTienda } from "@/estado/Tienda";

const FILTROS: (Categoria | "todas")[] = ["todas", "planta", "insumo", "servicio"];

export function Catalogo() {
  const { entidades } = useDatos();
  const [filtro, setFiltro] = useState<Categoria | "todas">("todas");
  const [aviso, setAviso] = useState<string | null>(null);
  const ofertas = entidades.ofertas.filter((o) => filtro === "todas" || o.categoria === filtro);

  return (
    <div>
      <Titulo bajada="Cada planta, su origen y su precio. Lo que no hace el vivero lo hace un proveedor asociado.">Catálogo</Titulo>

      <div role="group" aria-label="Filtrar por categoría" className="mb-4 flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filtro === f}
            onClick={() => setFiltro(f)}
            className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${filtro === f ? "border-monte bg-monte text-arena" : "border-monte/30 bg-white text-monte"}`}
          >
            {f === "todas" ? "Todo" : NOMBRE_CATEGORIA[f]}
          </button>
        ))}
      </div>

      {aviso && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-salvia bg-salvia/10 p-3 text-sm text-monte">
          <span>{aviso}</span>
          <EnlaceBoton to="/carrito">Ver carrito</EnlaceBoton>
        </div>
      )}

      {ofertas.length === 0 ? (
        <Vacio titulo="No hay ofertas en esta categoría." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ofertas.map((o) => (
            <li key={o.id}>
              <FichaOferta oferta={o} onAgregada={setAviso} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FichaOferta({ oferta, onAgregada }: { oferta: Oferta; onAgregada: (m: string) => void }) {
  const { entidades } = useDatos();
  const { carrito, setCarrito } = useTienda();
  const disp = disponibilidad(entidades, oferta, relojSistema());
  const enCarrito = carrito.filter((l) => l.ofertaId === oferta.id).reduce((s, l) => s + l.cantidad, 0);
  const maximo = Math.max(0, disp.maximo - (oferta.tipo === "producto" ? enCarrito : 0));
  const [cantidad, setCantidad] = useState(1);
  const propio = esPropio(entidades, oferta.proveedorId);
  const id = `cant-${oferta.id}`;

  const agregar = () => {
    if (cantidad < 1 || cantidad > maximo) return;
    setCarrito((previo) => {
      const existe = previo.find((l) => l.ofertaId === oferta.id);
      if (existe) return previo.map((l) => (l.ofertaId === oferta.id ? { ...l, cantidad: l.cantidad + cantidad } : l));
      return [...previo, { ofertaId: oferta.id, cantidad, fechaServicio: null }];
    });
    onAgregada(`Agregaste ${cantidad} × ${oferta.nombre} al carrito.`);
    setCantidad(1);
  };

  return (
    <Ficha className="flex h-full flex-col">
      <p className="text-xs font-bold tracking-wide text-piedra uppercase">{NOMBRE_CATEGORIA[oferta.categoria]}</p>
      <h2 className="mt-1 text-lg font-semibold">{oferta.nombre}</h2>
      <p className="text-sm text-piedra">{oferta.unidad}</p>
      <p className="mt-2 text-sm">
        {propio ? "Del vivero." : oferta.tipo === "servicio" ? `Lo hace un proveedor asociado: ${nombreProveedor(entidades, oferta.proveedorId)}.` : `De un productor asociado: ${nombreProveedor(entidades, oferta.proveedorId)}.`}
      </p>
      <p className="mt-3 font-titulo text-2xl text-monte">
        <Monto valor={precioVigente(oferta).precio} />
      </p>
      <p className="text-xs text-piedra">
        por {oferta.unidad} · {oferta.tipo === "servicio" ? `se hace en ${oferta.plazoDias} ${oferta.plazoDias === 1 ? "día" : "días"}` : `listo en ${oferta.plazoDias} días`}
      </p>
      <p className={`mt-2 text-sm font-semibold ${disp.agotada ? "text-ladrillo" : "text-monte"}`}>{disp.texto}</p>
      {enCarrito > 0 && <p className="text-xs text-piedra">Ya tenés {enCarrito} en el carrito.</p>}

      <div className="mt-auto flex items-end gap-2 pt-4">
        {disp.agotada || maximo === 0 ? (
          <p className="text-sm text-piedra">{disp.agotada ? "No se puede agregar al carrito." : "Ya agregaste todo lo disponible."}</p>
        ) : (
          <>
            <div className="w-24">
              <label htmlFor={id} className="text-xs font-semibold">
                Cantidad
              </label>
              <input
                id={id}
                type="number"
                inputMode="numeric"
                min={1}
                max={maximo}
                value={cantidad}
                onChange={(ev) => setCantidad(Math.max(1, Math.min(maximo, Math.floor(Number(ev.target.value) || 1))))}
                className={estiloCampo}
              />
            </div>
            <Boton onClick={agregar} className="flex-1">
              Agregar
            </Boton>
          </>
        )}
      </div>
    </Ficha>
  );
}
