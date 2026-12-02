import { useState } from "react";
import { NOMBRE_CATEGORIA } from "@/dominio/catalogo";
import { precioVigente, stockDe } from "@/dominio/reglas";
import { formatearInstante, relojSistema } from "@/dominio/reloj";
import { formatearPct } from "@/dominio/dinero";
import type { Categoria, Oferta } from "@/dominio/tipos";
import { AvisoError, AvisoExito, Boton, Campo, ChipAviso, Ficha, Monto, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { disponibilidad, nombreActor } from "@/estado/consultas";
import { useDatos, useOperacion, useTienda } from "@/estado/Tienda";

export function MisOfertas() {
  const { entidades: e } = useDatos();
  const { actor } = useTienda();
  const [elegido, setElegido] = useState(e.proveedores[0].id);
  const proveedorId = actor?.rol === "proveedor" ? actor.proveedorId! : elegido;
  const ofertas = e.ofertas.filter((o) => o.proveedorId === proveedorId);
  const [agregando, setAgregando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  return (
    <div>
      <Titulo bajada="Un precio nuevo crea una versión nueva: lo que ya se aceptó conserva el precio con el que se aceptó.">
        {actor?.rol === "proveedor" ? "Mis ofertas" : "Ofertas por proveedor"}
      </Titulo>
      {actor?.rol === "admin" && (
        <div className="mb-4 max-w-sm">
          <Campo id="of-prov" etiqueta="Proveedor">
            <select
              id="of-prov"
              value={elegido}
              onChange={(ev) => {
                setElegido(ev.target.value);
                setAgregando(false);
                setAviso(null);
              }}
              className={estiloCampo}
            >
              {e.proveedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      )}
      <div className="mb-4 flex flex-col gap-4">
        {aviso && <AvisoExito mensaje={aviso} />}
        {agregando ? (
          <Ficha>
            <FormularioOferta
              proveedorId={proveedorId}
              onGuardada={(mensaje) => {
                setAgregando(false);
                setAviso(mensaje);
              }}
              onCerrar={() => setAgregando(false)}
            />
          </Ficha>
        ) : (
          <Boton
            className="self-start"
            onClick={() => {
              setAviso(null);
              setAgregando(true);
            }}
          >
            Agregar oferta
          </Boton>
        )}
      </div>
      {ofertas.length === 0 ? (
        <Vacio titulo={actor?.rol === "proveedor" ? "Todavía no tenés ofertas." : "Este proveedor no tiene ofertas."}>Agregá la primera con el botón de arriba.</Vacio>
      ) : (
        <ul className="flex flex-col gap-4">
          {ofertas.map((o) => (
            <li key={o.id}>
              <FichaOfertaProveedor oferta={o} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FichaOfertaProveedor({ oferta }: { oferta: Oferta }) {
  const { entidades: e } = useDatos();
  const zona = e.configuracion.zonaHoraria;
  const vigente = precioVigente(oferta);
  const stock = oferta.tipo === "producto" ? stockDe(e, oferta.id) : null;
  return (
    <Ficha>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-piedra">
            {NOMBRE_CATEGORIA[oferta.categoria]}
            {oferta.bajoConsumoAgua && " · Bajo consumo de agua"}
            {oferta.pausada && <ChipAviso texto="Pausada" />}
          </p>
          <h2 className="text-lg font-semibold">{oferta.nombre}</h2>
          <p className="text-sm text-piedra">
            {oferta.unidad} · plazo {oferta.plazoDias} {oferta.plazoDias === 1 ? "día" : "días"}
          </p>
        </div>
        <p className="font-titulo text-2xl text-monte">
          <Monto valor={vigente.precio} />
          <span className="block text-right font-texto text-xs text-piedra">versión {vigente.version}</span>
        </p>
      </div>

      {stock ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {[
            ["Ingresado", stock.ingresado],
            ["Reservado", stock.reservado],
            ["Entregado", stock.consumido],
            ["Disponible", stock.disponible],
          ].map(([k, v]) => (
            <div key={k} className="rounded-md bg-arena p-2">
              <dt className="text-xs text-piedra">{k}</dt>
              <dd className={`cifras text-lg font-semibold ${k === "Disponible" && v === 0 ? "text-ladrillo" : ""}`}>{v === 0 && k === "Disponible" ? "Sin stock" : v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-sm">
          Cupo semanal: <strong>{oferta.cupoSemanal}</strong> · {disponibilidad(e, oferta, relojSistema()).texto}
        </p>
      )}
      {stock && <p className="mt-1 text-xs text-piedra">Reservado = partes confirmadas o listas. Entregado = partes entregadas o liquidadas. Disponible = ingresado − reservado − entregado.</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <CambiarPrecio oferta={oferta} />
        {oferta.tipo === "producto" ? <MoverStock oferta={oferta} /> : <CambiarCupo oferta={oferta} />}
      </div>

      <Pausar oferta={oferta} />

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-monte">Historial de precios ({oferta.versiones.length})</summary>
        <ol className="mt-2 flex flex-col gap-1">
          {[...oferta.versiones].reverse().map((v) => (
            <li key={v.version}>
              Versión {v.version}: <Monto valor={v.precio} /> desde {formatearInstante(v.desde, zona)} ({nombreActor(e, v.actorId)})
            </li>
          ))}
        </ol>
      </details>
    </Ficha>
  );
}

function Pausar({ oferta }: { oferta: Oferta }) {
  const op = useOperacion();
  return (
    <div className="mt-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Boton
          variante="secundario"
          onClick={() =>
            op.hacer(
              "cambiarPausaOferta",
              { entidad: "oferta", id: oferta.id },
              { pausada: !oferta.pausada },
              oferta.revision,
              oferta.pausada ? "La oferta volvió al catálogo." : "La oferta quedó pausada: ya no aparece en el catálogo.",
            )
          }
        >
          {oferta.pausada ? "Reactivar oferta" : "Pausar oferta"}
        </Boton>
        <p className="min-w-0 flex-1 text-xs text-piedra">
          {oferta.pausada ? "No aparece en el catálogo ni se puede pedir. Los pedidos ya hechos siguen igual." : "Al pausarla deja de aparecer en el catálogo. Los pedidos ya hechos siguen igual."}
        </p>
      </div>
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
      {op.exito && <AvisoExito mensaje={op.exito} />}
    </div>
  );
}

function CambiarPrecio({ oferta }: { oferta: Oferta }) {
  const op = useOperacion();
  const vigente = precioVigente(oferta);
  const [precio, setPrecio] = useState(String(vigente.precio));
  const [revisando, setRevisando] = useState(false);
  // Revisión de la oferta que la persona tenía en pantalla al empezar a revisar el cambio.
  const [revisionVista, setRevisionVista] = useState(oferta.revision);
  const nuevo = Math.floor(Number(precio));
  const valido = Number.isInteger(nuevo) && nuevo > 0 && nuevo !== vigente.precio;
  const id = `precio-${oferta.id}`;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-monte/15 p-3">
      <Campo id={id} etiqueta="Precio nuevo (CLP)">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          value={precio}
          onChange={(ev) => {
            setPrecio(ev.target.value);
            setRevisando(false);
            op.limpiar();
          }}
          className={estiloCampo}
        />
      </Campo>
      {revisando && valido ? (
        <div className="flex flex-col gap-2 rounded-md bg-ocre/15 p-2 text-sm">
          <p>
            Pasa de <Monto valor={vigente.precio} /> (versión {vigente.version}) a <Monto valor={nuevo} className="font-bold" /> (versión {vigente.version + 1}). Las partes ya
            aceptadas conservan el precio anterior; los pedidos nuevos usan el nuevo.
          </p>
          <div className="flex flex-wrap gap-2">
            <Boton
              onClick={() => {
                const r = op.hacer("cambiarPrecioOferta", { entidad: "oferta", id: oferta.id }, { precio: nuevo }, revisionVista, `Precio actualizado: versión ${vigente.version + 1}.`);
                if (r?.ok) setRevisando(false);
              }}
            >
              Confirmar precio nuevo
            </Boton>
            <Boton
              variante="secundario"
              onClick={() => {
                setRevisando(false);
                op.limpiar();
              }}
            >
              Volver
            </Boton>
          </div>
          <p className="text-xs text-piedra">Estás revisando la oferta en su revisión {revisionVista}.</p>
        </div>
      ) : (
        <Boton
          variante="secundario"
          disabled={!valido}
          onClick={() => {
            setRevisionVista(oferta.revision);
            setRevisando(true);
          }}
        >
          Revisar cambio de precio
        </Boton>
      )}
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
      {op.exito && <AvisoExito mensaje={op.exito} />}
    </div>
  );
}

function MoverStock({ oferta }: { oferta: Oferta }) {
  const op = useOperacion();
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const n = Math.trunc(Number(cantidad));
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-monte/15 p-3">
      <div className="grid grid-cols-[6rem_1fr] gap-2">
        <Campo id={`st-${oferta.id}`} etiqueta="Cantidad">
          <input id={`st-${oferta.id}`} type="number" inputMode="numeric" value={cantidad} onChange={(ev) => setCantidad(ev.target.value)} className={estiloCampo} />
        </Campo>
        <Campo id={`stm-${oferta.id}`} etiqueta="Motivo">
          <input id={`stm-${oferta.id}`} value={motivo} onChange={(ev) => setMotivo(ev.target.value)} className={estiloCampo} placeholder="Ej.: llegó una tanda nueva" />
        </Campo>
      </div>
      <p className="text-xs text-piedra">Número negativo para descontar (por ejemplo, una merma).</p>
      <Boton
        variante="secundario"
        disabled={!n}
        onClick={() => {
          const r = op.hacer("ingresarStock", { entidad: "oferta", id: oferta.id }, { cantidad: n, motivo }, oferta.revision, n > 0 ? `Se sumaron ${n} al stock.` : `Se descontaron ${-n} del stock.`);
          if (r?.ok) {
            setCantidad("");
            setMotivo("");
          }
        }}
      >
        Registrar movimiento de stock
      </Boton>
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
      {op.exito && <AvisoExito mensaje={op.exito} />}
    </div>
  );
}

function CambiarCupo({ oferta }: { oferta: Oferta }) {
  const op = useOperacion();
  const [cupo, setCupo] = useState(String(oferta.cupoSemanal ?? 0));
  const n = Math.trunc(Number(cupo));
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-monte/15 p-3">
      <Campo id={`cupo-${oferta.id}`} etiqueta="Cupo por semana" ayuda="Cada semana (lunes a domingo) tiene su propio cupo.">
        <input id={`cupo-${oferta.id}`} type="number" inputMode="numeric" min={0} value={cupo} onChange={(ev) => setCupo(ev.target.value)} className={estiloCampo} />
      </Campo>
      <Boton
        variante="secundario"
        disabled={n === oferta.cupoSemanal || n < 0}
        onClick={() => op.hacer("cambiarCupoSemanal", { entidad: "oferta", id: oferta.id }, { cupo: n }, oferta.revision, `Cupo semanal: ${n}.`)}
      >
        Guardar cupo
      </Boton>
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
      {op.exito && <AvisoExito mensaje={op.exito} />}
    </div>
  );
}

/** Número escrito en un campo; vacío no es cero. */
const numero = (v: string) => (v.trim() === "" ? null : Number(v));

function FormularioOferta({ proveedorId, onGuardada, onCerrar }: { proveedorId: string; onGuardada: (mensaje: string) => void; onCerrar: () => void }) {
  const { entidades: e } = useDatos();
  const proveedor = e.proveedores.find((p) => p.id === proveedorId)!;
  const op = useOperacion();
  const [d, setD] = useState({ nombre: "", categoria: proveedor.rubro as Categoria, unidad: "", precio: "", plazoDias: "", disponible: "", bajoConsumoAgua: false });
  const cambiar = (cambios: Partial<typeof d>) => {
    setD((previo) => ({ ...previo, ...cambios }));
    op.limpiar();
  };
  const servicio = d.categoria === "servicio";
  const exito = `Agregaste ${d.nombre.trim()}. Ya aparece en el catálogo.`;
  const alTerminar = (r: { ok: boolean } | null) => {
    if (r?.ok) onGuardada(exito);
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(ev) => {
        ev.preventDefault();
        alTerminar(
          op.hacer(
            "crearOferta",
            { entidad: "oferta", id: "nueva" },
            { ...d, proveedorId, precio: numero(d.precio), plazoDias: numero(d.plazoDias), disponible: numero(d.disponible) },
            null,
            exito,
          ),
        );
      }}
    >
      <h2 className="text-lg font-semibold">Oferta nueva de {proveedor.nombre}</h2>
      <Campo id="nueva-nombre" etiqueta="Nombre">
        <input id="nueva-nombre" autoFocus value={d.nombre} onChange={(ev) => cambiar({ nombre: ev.target.value })} className={estiloCampo} />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo
          id="nueva-categoria"
          etiqueta="Categoría"
          ayuda={proveedor.esPropio ? "Lo propio del vivero no paga comisión." : `Comisión del vivero: ${formatearPct(e.configuracion.comisionesBps[d.categoria])}.`}
        >
          <select id="nueva-categoria" value={d.categoria} onChange={(ev) => cambiar({ categoria: ev.target.value as Categoria })} className={estiloCampo}>
            {(Object.keys(NOMBRE_CATEGORIA) as Categoria[]).map((c) => (
              <option key={c} value={c}>
                {NOMBRE_CATEGORIA[c]}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="nueva-unidad" etiqueta="Unidad" ayuda="Cómo se vende: bolsa de 3 litros, saco, metro lineal.">
          <input id="nueva-unidad" value={d.unidad} onChange={(ev) => cambiar({ unidad: ev.target.value })} className={estiloCampo} />
        </Campo>
        <Campo id="nueva-precio" etiqueta="Precio por unidad (CLP)">
          <input id="nueva-precio" type="number" inputMode="numeric" min={1} value={d.precio} onChange={(ev) => cambiar({ precio: ev.target.value })} className={estiloCampo} />
        </Campo>
        <Campo id="nueva-plazo" etiqueta="Plazo (días)" ayuda={servicio ? "Cuánto tarda en hacerse." : "Cuánto tarda en estar listo."}>
          <input id="nueva-plazo" type="number" inputMode="numeric" min={1} value={d.plazoDias} onChange={(ev) => cambiar({ plazoDias: ev.target.value })} className={estiloCampo} />
        </Campo>
        <Campo id="nueva-disponible" etiqueta={servicio ? "Cupo por semana" : "Stock inicial"}>
          <input id="nueva-disponible" type="number" inputMode="numeric" min={0} value={d.disponible} onChange={(ev) => cambiar({ disponible: ev.target.value })} className={estiloCampo} />
        </Campo>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm font-semibold">
          <input type="checkbox" checked={d.bajoConsumoAgua} onChange={(ev) => cambiar({ bajoConsumoAgua: ev.target.checked })} className="size-5 accent-salvia" />
          Bajo consumo de agua
        </label>
      </div>
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? () => alTerminar(op.reintentar()) : undefined} />}
      <div className="flex flex-wrap gap-2">
        <Boton type="submit">Agregar oferta</Boton>
        <Boton variante="secundario" onClick={onCerrar}>
          Volver
        </Boton>
      </div>
    </form>
  );
}
