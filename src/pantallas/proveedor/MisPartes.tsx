import { useState } from "react";
import { relojSistema, formatearInstante } from "@/dominio/reloj";
import { tipoParte } from "@/dominio/reglas";
import type { EstadoParte, Parte } from "@/dominio/tipos";
import { describirEntrega, TarjetaParte } from "@/componentes/DetallePedido";
import { AvisoError, AvisoExito, Boton, Campo, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { disponibilidad, nombreCliente } from "@/estado/consultas";
import { useDatos, useOperacion, useTienda } from "@/estado/Tienda";

type Pestana = "Pendientes" | "Confirmadas" | "Listas y realizadas" | "Cerradas" | "Rechazadas";
const PESTANAS: { nombre: Pestana; estados: EstadoParte[] }[] = [
  { nombre: "Pendientes", estados: ["Pendiente"] },
  { nombre: "Confirmadas", estados: ["Confirmada"] },
  { nombre: "Listas y realizadas", estados: ["Lista", "Realizada"] },
  { nombre: "Cerradas", estados: ["Entregada", "Liquidada"] },
  { nombre: "Rechazadas", estados: ["Rechazada"] },
];

export function MisPartes() {
  const { entidades: e } = useDatos();
  const { actor } = useTienda();
  const terceros = e.proveedores;
  const [elegido, setElegido] = useState(actor?.proveedorId ?? terceros[0].id);
  const proveedorId = actor?.rol === "proveedor" ? actor.proveedorId! : elegido;
  const [pestana, setPestana] = useState<Pestana>("Pendientes");
  const [aviso, setAviso] = useState<string | null>(null);

  const cancelados = new Set(e.pedidos.filter((p) => p.cancelacion).map((p) => p.id));
  const mias = e.partes.filter((p) => p.proveedorId === proveedorId && !cancelados.has(p.pedidoId));
  const actual = PESTANAS.find((x) => x.nombre === pestana)!;
  const visibles = mias
    .filter((p) => actual.estados.includes(p.estado))
    .sort((a, b) => (a.asignadaEn < b.asignadaEn ? 1 : -1));

  return (
    <div>
      <Titulo bajada="Confirmá o rechazá cada parte. Confirmar reserva el stock o el cupo; rechazar lo devuelve.">
        {actor?.rol === "proveedor" ? "Mis partes" : "Partes por proveedor"}
      </Titulo>

      {actor?.rol === "admin" && (
        <div className="mb-4 max-w-sm">
          <Campo id="prov" etiqueta="Proveedor">
            <select id="prov" value={elegido} onChange={(ev) => setElegido(ev.target.value)} className={estiloCampo}>
              {terceros.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      )}

      <div role="tablist" aria-label="Estado de las partes" className="mb-4 flex gap-1 overflow-x-auto">
        {PESTANAS.map((x) => {
          const n = mias.filter((p) => x.estados.includes(p.estado)).length;
          return (
            <button
              key={x.nombre}
              type="button"
              role="tab"
              aria-selected={pestana === x.nombre}
              onClick={() => {
                setPestana(x.nombre);
                setAviso(null);
              }}
              className={`min-h-11 rounded-md px-3 text-sm font-semibold whitespace-nowrap ${pestana === x.nombre ? "bg-monte text-arena" : "border border-monte/20 bg-white text-monte"}`}
            >
              {x.nombre} ({n})
            </button>
          );
        })}
      </div>

      {aviso && (
        <div className="mb-4">
          <AvisoExito mensaje={aviso} />
        </div>
      )}

      {visibles.length === 0 ? (
        <Vacio titulo={`No hay partes ${pestana.toLowerCase()}.`}>
          {pestana === "Pendientes" && "Cuando una clienta pida algo tuyo, la parte aparece acá para confirmar."}
        </Vacio>
      ) : (
        <ul className="flex flex-col gap-4">
          {visibles.map((p) => (
            <li key={p.id}>
              <ParteProveedor parte={p} onHecho={setAviso} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ParteProveedor({ parte, onHecho }: { parte: Parte; onHecho: (m: string | null) => void }) {
  const { entidades: e } = useDatos();
  const { hacer, error, reintentar, puedeReintentar } = useOperacion();
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const pedido = e.pedidos.find((p) => p.id === parte.pedidoId)!;
  const zona = e.configuracion.zonaHoraria;
  const ahora = relojSistema();
  const servicio = tipoParte(parte) === "servicio";

  const mover = (tipo: "confirmarParte" | "rechazarParte" | "marcarLista" | "marcarRealizada", mensaje: string, datos: Record<string, unknown> = {}) => {
    const r = hacer(tipo, { entidad: "parte", id: parte.id }, datos, parte.revision, mensaje);
    // Si falló, se borra el aviso de la operación anterior para que no quede junto al error.
    onHecho(r?.ok ? mensaje : null);
  };
  const conReintento = () => {
    const r = reintentar();
    onHecho(r?.ok ? "Se guardó al reintentar." : null);
  };

  return (
    <div>
      <p className="mb-1 text-sm text-piedra">
        Pedido N.º {pedido.numero} · {nombreCliente(e, pedido.clienteId)} · {formatearInstante(parte.asignadaEn, zona)} · {describirEntrega(pedido)}
      </p>
      <TarjetaParte e={e} parte={parte} mostrarComision>
        {parte.estado === "Pendiente" && (
          <ul className="mb-3 text-sm text-piedra">
            {parte.lineas.map((l) => {
              const oferta = e.ofertas.find((o) => o.id === l.ofertaId)!;
              return (
                <li key={l.id}>
                  {l.nombre}: {disponibilidad(e, oferta, ahora, l.fechaServicio ?? undefined).texto.toLowerCase()} · pide {l.cantidad}
                </li>
              );
            })}
          </ul>
        )}
        {error && (
          <div className="mb-3">
            <AvisoError mensaje={error} onReintentar={puedeReintentar ? conReintento : undefined} />
          </div>
        )}
        {rechazando ? (
          <div className="flex flex-col gap-2">
            <Campo id={`r-${parte.id}`} etiqueta="¿Por qué la rechazás?" ayuda="La clienta y Ventas ven este motivo.">
              <textarea id={`r-${parte.id}`} value={motivo} onChange={(ev) => setMotivo(ev.target.value)} rows={2} className={estiloCampo} />
            </Campo>
            <div className="flex flex-wrap gap-2">
              <Boton
                variante="peligro"
                onClick={() =>
                  mover("rechazarParte", parte.estado === "Confirmada" ? "Rechazaste la parte y se devolvió lo reservado." : "Rechazaste la parte.", { motivo })
                }
              >
                Confirmar rechazo
              </Boton>
              <Boton variante="secundario" onClick={() => setRechazando(false)}>
                Volver
              </Boton>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {parte.estado === "Pendiente" && <Boton onClick={() => mover("confirmarParte", `Confirmaste la parte del pedido N.º ${pedido.numero}: se reservó el stock o el cupo.`)}>Confirmar</Boton>}
            {parte.estado === "Confirmada" &&
              (servicio ? (
                <Boton onClick={() => mover("marcarRealizada", `Marcaste como Realizada la parte del pedido N.º ${pedido.numero}.`)}>Marcar realizada</Boton>
              ) : (
                <Boton onClick={() => mover("marcarLista", `Marcaste como Lista la parte del pedido N.º ${pedido.numero}.`)}>Marcar lista</Boton>
              ))}
            {(parte.estado === "Pendiente" || parte.estado === "Confirmada") && (
              <Boton variante="peligro" onClick={() => setRechazando(true)}>
                Rechazar
              </Boton>
            )}
          </div>
        )}
      </TarjetaParte>
    </div>
  );
}
