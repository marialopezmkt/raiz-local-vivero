import { useState } from "react";
import { NOMBRE_CATEGORIA } from "@/dominio/catalogo";
import { precioVigente, stockDe } from "@/dominio/reglas";
import { formatearInstante, relojSistema } from "@/dominio/reloj";
import type { Oferta } from "@/dominio/tipos";
import { AvisoError, AvisoExito, Boton, Campo, Ficha, Monto, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { disponibilidad, nombreActor } from "@/estado/consultas";
import { useDatos, useOperacion, useTienda } from "@/estado/Tienda";

export function MisOfertas() {
  const { entidades: e } = useDatos();
  const { actor } = useTienda();
  const [elegido, setElegido] = useState(e.proveedores[0].id);
  const proveedorId = actor?.rol === "proveedor" ? actor.proveedorId! : elegido;
  const ofertas = e.ofertas.filter((o) => o.proveedorId === proveedorId);

  return (
    <div>
      <Titulo bajada="Un precio nuevo crea una versión nueva: lo que ya se aceptó conserva el precio con el que se aceptó.">
        {actor?.rol === "proveedor" ? "Mis ofertas" : "Ofertas por proveedor"}
      </Titulo>
      {actor?.rol === "admin" && (
        <div className="mb-4 max-w-sm">
          <Campo id="of-prov" etiqueta="Proveedor">
            <select id="of-prov" value={elegido} onChange={(ev) => setElegido(ev.target.value)} className={estiloCampo}>
              {e.proveedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      )}
      {ofertas.length === 0 ? (
        <Vacio titulo="Este proveedor no tiene ofertas." />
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
          <p className="text-xs font-semibold text-piedra">{NOMBRE_CATEGORIA[oferta.categoria]}</p>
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
