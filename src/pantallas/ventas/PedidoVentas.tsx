import { useState } from "react";
import { useParams } from "react-router-dom";
import { NOMBRE_CATEGORIA } from "@/dominio/catalogo";
import { faltante, partesDePedido, precioVigente, totalesDe } from "@/dominio/reglas";
import { relojSistema } from "@/dominio/reloj";
import { ESTADOS_CONSUMIDO } from "@/dominio/transiciones";
import type { Oferta, Parte } from "@/dominio/tipos";
import { CabeceraPedido, Comparacion, DiferenciaPrecio, TarjetaParte, TotalesPedido } from "@/componentes/DetallePedido";
import { AvisoError, AvisoExito, Boton, Campo, EnlaceBoton, Ficha, Monto, Vacio, estiloCampo } from "@/componentes/ui";
import { contar, disponibilidad, nombreProveedor } from "@/estado/consultas";
import { useDatos, useOperacion } from "@/estado/Tienda";
import { CancelarPedido } from "../cliente/PedidoCliente";
import { reconstruirPedido } from "@/dominio/conciliacion";
import { formatearCLP } from "@/dominio/dinero";
import { ListaEventos } from "@/componentes/Historial";

export function PedidoVentas() {
  const { id } = useParams();
  const { entidades: e } = useDatos();
  const pago = useOperacion();
  const pedido = e.pedidos.find((p) => p.id === id);
  if (!pedido) {
    return (
      <Vacio titulo="No encontramos ese pedido.">
        <EnlaceBoton to="/ventas/pedidos">Volver a pedidos</EnlaceBoton>
      </Vacio>
    );
  }
  const partes = partesDePedido(e, pedido.id);

  return (
    <div className="flex flex-col gap-4">
      <EnlaceBoton to="/ventas/pedidos" variante="texto">
        ← Pedidos
      </EnlaceBoton>
      <CabeceraPedido e={e} pedido={pedido}>
        {!pedido.pago && !pedido.cancelacion && (
          <div className="mt-3 flex flex-col gap-2">
            {pago.error && <AvisoError mensaje={pago.error} onReintentar={pago.puedeReintentar ? pago.reintentar : undefined} />}
            <div>
              <Boton onClick={() => pago.hacer("marcarPagado", { entidad: "pedido", id: pedido.id }, {}, pedido.revision, "Pago marcado.")}>Marcar como pagado</Boton>
            </div>
            <p className="text-xs text-piedra">No hay cobros reales: el pago de la clienta se marca a mano.</p>
          </div>
        )}
        {pago.exito && (
          <div className="mt-3">
            <AvisoExito mensaje={pago.exito} />
          </div>
        )}
      </CabeceraPedido>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">Partes del pedido</h2>
          {partes.map((p) => (
            <TarjetaParte key={p.id} e={e} parte={p} mostrarComision>
              {!pedido.cancelacion && <AccionesParte parte={p} />}
            </TarjetaParte>
          ))}
        </div>
        <div className="flex flex-col gap-4">
          <TotalesPedido e={e} pedido={pedido} />
          {!pedido.cancelacion && !partes.some((p) => ESTADOS_CONSUMIDO.includes(p.estado)) && <CancelarPedido pedidoId={pedido.id} revision={pedido.revision} />}
        </div>
      </div>
      <HistorialPedido pedidoId={pedido.id} />
    </div>
  );
}

/** Eventos del pedido, sus partes y sus propuestas, y la reconstrucción de cada parte desde esos eventos. */
function HistorialPedido({ pedidoId }: { pedidoId: string }) {
  const estado = useDatos();
  const e = estado.entidades;
  const partes = new Set(e.partes.filter((p) => p.pedidoId === pedidoId).map((p) => p.id));
  const propuestas = new Set(e.propuestas.filter((p) => partes.has(p.registro.id)).map((p) => p.id));
  const eventos = estado.eventos.filter((ev) => ev.entidad.id === pedidoId || partes.has(ev.entidad.id) || propuestas.has(ev.entidad.id));
  const reconstruccion = reconstruirPedido(estado, pedidoId);
  const sinEventos = reconstruccion.every((r) => r.sinEventos);
  return (
    <Ficha>
      <h2 className="text-lg font-semibold">Historial del pedido</h2>
      {sinEventos ? (
        <p className="mt-1 text-sm text-piedra">
          Este pedido viene de los datos de ejemplo: su historia está en las fichas, pero no tiene eventos propios en el registro, así que no se puede reconstruir desde eventos.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {reconstruccion.map((r) => (
            <li key={r.parteId} className={r.coincide ? "text-monte" : "text-ladrillo"}>
              {r.sinEventos
                ? `Parte ${r.parteId}: sin eventos propios.`
                : r.coincide
                  ? r.brutoEventos === null
                    ? `✓ Parte ${r.parteId}: los eventos dan ${r.estadoEventos}, igual que la ficha. El monto viene de los datos de ejemplo.`
                    : `✓ Parte ${r.parteId}: los eventos dan ${r.estadoEventos} y ${formatearCLP(r.brutoEventos)}, igual que la ficha.`
                  : `✗ Parte ${r.parteId}: los eventos dan ${r.estadoEventos ?? "sin estado"} y ${r.brutoEventos === null ? "sin monto" : formatearCLP(r.brutoEventos)}; la ficha dice ${r.estadoFicha} y ${formatearCLP(r.brutoFicha)}.`}
            </li>
          ))}
        </ul>
      )}
      {eventos.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-monte">Ver eventos ({eventos.length})</summary>
          <div className="mt-2">
            <ListaEventos e={e} eventos={[...eventos].reverse()} />
          </div>
        </details>
      )}
    </Ficha>
  );
}

function AccionesParte({ parte }: { parte: Parte }) {
  const { entidades: e } = useDatos();
  const op = useOperacion();
  const tienePropuesta = e.propuestas.some((p) => p.registro.id === parte.id && p.estado === "Pendiente");
  if (parte.estado === "Lista") {
    return (
      <div className="flex flex-col gap-2">
        {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
        {op.exito && <AvisoExito mensaje={op.exito} />}
        <div>
          <Boton onClick={() => op.hacer("marcarEntregada", { entidad: "parte", id: parte.id }, {}, parte.revision, "Parte marcada como Entregada.")}>Marcar entregada</Boton>
        </div>
      </div>
    );
  }
  if (parte.estado === "Rechazada") {
    if (tienePropuesta) return <p className="text-sm font-semibold text-monte">Hay una propuesta esperando la respuesta de la clienta.</p>;
    return <Reasignar parte={parte} />;
  }
  if (op.exito) return <AvisoExito mensaje={op.exito} />;
  return null;
}

interface Opcion {
  clave: string;
  proveedorId: string;
  ofertas: Oferta[];
  total: number;
  plazo: number;
  disponible: boolean;
  textoDisponibilidad: string;
}

/** Opciones de reemplazo: mismas categorías, todas de un mismo proveedor distinto del que rechazó. */
function opcionesPara(e: ReturnType<typeof useDatos>["entidades"], parte: Parte): Opcion[] {
  const ahora = relojSistema();
  const opciones: Opcion[] = [];
  for (const prov of e.proveedores) {
    if (prov.id === parte.proveedorId) continue;
    const porLinea = parte.lineas.map((l) => e.ofertas.filter((o) => !o.pausada && o.proveedorId === prov.id && o.categoria === l.categoria));
    if (porLinea.some((c) => c.length === 0)) continue;
    let combinaciones: Oferta[][] = [[]];
    for (const candidatas of porLinea) combinaciones = combinaciones.flatMap((c) => candidatas.map((o) => [...c, o])).slice(0, 12);
    for (const ofertas of combinaciones) {
      const nuevas = parte.lineas.map((l, i) => ({ ofertaId: ofertas[i].id, cantidad: l.cantidad, fechaServicio: l.fechaServicio }));
      const falta = faltante(e, nuevas);
      opciones.push({
        clave: `${prov.id}:${ofertas.map((o) => o.id).join("+")}`,
        proveedorId: prov.id,
        ofertas,
        total: parte.lineas.reduce((s, l, i) => s + l.cantidad * precioVigente(ofertas[i]).precio, 0),
        plazo: Math.max(...ofertas.map((o) => o.plazoDias)),
        disponible: !falta,
        textoDisponibilidad: falta
          ? falta.mensaje
          : ofertas.map((o, i) => `${o.nombre}: ${disponibilidad(e, o, ahora, parte.lineas[i].fechaServicio ?? undefined).texto.toLowerCase()}`).join(" · "),
      });
    }
  }
  return opciones.sort((a, b) => Number(b.disponible) - Number(a.disponible) || a.total - b.total);
}

function Reasignar({ parte }: { parte: Parte }) {
  const { entidades: e } = useDatos();
  const op = useOperacion();
  const [abierto, setAbierto] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  // Revisión de la parte que se estaba mirando al abrir la reasignación.
  const [revisionVista, setRevisionVista] = useState(parte.revision);
  if (!abierto) {
    return (
      <Boton
        variante="secundario"
        onClick={() => {
          setRevisionVista(parte.revision);
          setAbierto(true);
        }}
      >
        Reasignar a otra oferta
      </Boton>
    );
  }
  const opciones = opcionesPara(e, parte);
  const opcion = opciones.find((o) => o.clave === elegida);
  const totalAntes = totalesDe(parte.lineas).bruto;
  const plazoAntes = Math.max(...parte.lineas.map((l) => e.ofertas.find((o) => o.id === l.ofertaId)?.plazoDias ?? 0));
  const categorias = [...new Set(parte.lineas.map((l) => NOMBRE_CATEGORIA[l.categoria]))].join(" y ");

  const enviar = () => {
    if (!opcion) return;
    op.hacer(
      "proponerReasignacion",
      { entidad: "parte", id: parte.id },
      { reemplazos: parte.lineas.map((l, i) => ({ lineaId: l.id, ofertaId: opcion.ofertas[i].id })), motivo },
      revisionVista,
      "Propuesta enviada. La clienta ve el cambio de precio y decide.",
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold">Reasignar: elegí otra oferta de {categorias}</p>
      {opciones.length === 0 ? (
        <p className="text-sm text-piedra">No hay ofertas de otro proveedor en la misma categoría.</p>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Opciones de reemplazo</legend>
          {opciones.map((o) => (
            <label
              key={o.clave}
              className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${elegida === o.clave ? "border-salvia bg-salvia/10" : "border-monte/20 bg-white"} ${o.disponible ? "" : "opacity-60"}`}
            >
              <input type="radio" name={`re-${parte.id}`} disabled={!o.disponible} checked={elegida === o.clave} onChange={() => setElegida(o.clave)} className="mt-1 size-5 accent-salvia" />
              <span className="flex-1">
                <span className="block font-semibold">
                  {o.ofertas.map((x, i) => `${parte.lineas[i].cantidad} × ${x.nombre}`).join(" + ")} · {nombreProveedor(e, o.proveedorId)}
                </span>
                <span className="block">
                  Total <Monto valor={o.total} /> · plazo {contar(o.plazo, "día", "días")}
                </span>
                <span className={`block text-xs ${o.disponible ? "text-piedra" : "text-ladrillo"}`}>{o.textoDisponibilidad}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {opcion && (
        <div className="rounded-lg border border-monte/15 p-3">
          <p className="mb-2 text-sm font-semibold">Comparación antes de proponer</p>
          <Comparacion
            filas={[
              { etiqueta: "Proveedor", antes: nombreProveedor(e, parte.proveedorId), despues: nombreProveedor(e, opcion.proveedorId) },
              {
                etiqueta: "Oferta",
                antes: parte.lineas.map((l) => `${l.cantidad} × ${l.nombre}`).join(" + "),
                despues: opcion.ofertas.map((o, i) => `${parte.lineas[i].cantidad} × ${o.nombre}`).join(" + "),
              },
              { etiqueta: "Disponibilidad", antes: "Rechazada", despues: opcion.textoDisponibilidad },
              { etiqueta: "Plazo", antes: contar(plazoAntes, "día", "días"), despues: contar(opcion.plazo, "día", "días") },
              { etiqueta: "Total", antes: <Monto valor={totalAntes} />, despues: <Monto valor={opcion.total} className="font-bold" /> },
            ]}
          />
          <div className="mt-2">
            <DiferenciaPrecio antes={totalAntes} despues={opcion.total} />
          </div>
        </div>
      )}
      <Campo id={`mot-${parte.id}`} etiqueta="Motivo (lo ve la clienta)">
        <input id={`mot-${parte.id}`} value={motivo} onChange={(ev) => setMotivo(ev.target.value)} className={estiloCampo} />
      </Campo>
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
      {op.exito && <AvisoExito mensaje={op.exito} />}
      <div className="flex flex-wrap gap-2">
        <Boton onClick={enviar} disabled={!opcion}>
          Enviar propuesta a la clienta
        </Boton>
        <Boton variante="secundario" onClick={() => setAbierto(false)}>
          Cerrar
        </Boton>
      </div>
    </div>
  );
}
