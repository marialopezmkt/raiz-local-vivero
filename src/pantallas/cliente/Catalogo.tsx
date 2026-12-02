import { useState } from "react";
import { NOMBRE_CATEGORIA } from "@/dominio/catalogo";
import { filtrarCatalogo, SIN_FILTROS } from "@/dominio/oferta";
import { precioVigente } from "@/dominio/reglas";
import { relojSistema } from "@/dominio/reloj";
import type { Categoria, Oferta } from "@/dominio/tipos";
import { Boton, Campo, EnlaceBoton, Ficha, Monto, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { disponibilidad, esPropio, nombreProveedor } from "@/estado/consultas";
import { useDatos, useTienda } from "@/estado/Tienda";

const CATEGORIAS: (Categoria | null)[] = [null, "planta", "insumo", "servicio"];

export function Catalogo() {
  const { entidades } = useDatos();
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const cambiar = (cambios: Partial<typeof filtros>) => setFiltros((previo) => ({ ...previo, ...cambios }));
  const [aviso, setAviso] = useState<string | null>(null);
  const ofertas = filtrarCatalogo(entidades, filtros);
  const hayFiltros = JSON.stringify(filtros) !== JSON.stringify(SIN_FILTROS);

  return (
    <div>
      <Titulo bajada="Cada planta, su origen y su precio. Lo que no hace el vivero lo hace un proveedor asociado.">Catálogo</Titulo>

      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <Campo id="buscar" etiqueta="Buscar">
          <input id="buscar" type="search" value={filtros.texto} onChange={(ev) => cambiar({ texto: ev.target.value })} placeholder="Ej.: lavanda, riego, cerco" className={estiloCampo} />
        </Campo>
        <Campo id="filtro-proveedor" etiqueta="Proveedor">
          <select id="filtro-proveedor" value={filtros.proveedorId ?? ""} onChange={(ev) => cambiar({ proveedorId: ev.target.value || null })} className={estiloCampo}>
            <option value="">Todos</option>
            {entidades.proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </Campo>
      </div>
      <div role="group" aria-label="Filtrar por categoría" className="mb-2 flex flex-wrap gap-2">
        {CATEGORIAS.map((f) => (
          <button
            key={f ?? "todas"}
            type="button"
            aria-pressed={filtros.categoria === f}
            onClick={() => cambiar({ categoria: f })}
            className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${filtros.categoria === f ? "border-monte bg-monte text-arena" : "border-monte/30 bg-white text-monte"}`}
          >
            {f === null ? "Todo" : NOMBRE_CATEGORIA[f]}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-x-4">
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={filtros.bajoConsumoAgua} onChange={(ev) => cambiar({ bajoConsumoAgua: ev.target.checked })} className="size-5 accent-salvia" />
          Solo bajo consumo de agua
        </label>
        <p role="status" className="text-sm text-piedra">
          {ofertas.length} {ofertas.length === 1 ? "oferta" : "ofertas"}
        </p>
        {hayFiltros && ofertas.length > 0 && (
          <Boton variante="texto" onClick={() => setFiltros(SIN_FILTROS)}>
            Limpiar filtros
          </Boton>
        )}
      </div>

      {aviso && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-salvia bg-salvia/10 p-3 text-sm text-monte">
          <span>{aviso}</span>
          <EnlaceBoton to="/carrito">Ver carrito</EnlaceBoton>
        </div>
      )}

      {ofertas.length === 0 ? (
        <Vacio titulo={hayFiltros ? "No hay ofertas con estos filtros." : "Por ahora no hay ofertas."}>
          {hayFiltros && (
            <>
              <p className="mb-3">Probá con otra palabra o sacá algún filtro.</p>
              <Boton variante="secundario" onClick={() => setFiltros(SIN_FILTROS)}>
                Limpiar filtros
              </Boton>
            </>
          )}
        </Vacio>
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
      {oferta.bajoConsumoAgua && <p className="mt-1 text-xs font-semibold text-monte">Bajo consumo de agua</p>}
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
