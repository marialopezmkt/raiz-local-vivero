import { useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { formatearCLP } from "@/dominio/dinero";
import { partesDePedido, totalesDe, totalPedido } from "@/dominio/reglas";
import { enlaceWhatsApp, resumenPedido } from "@/dominio/resumen";
import { ESTADOS_CONSUMIDO } from "@/dominio/transiciones";
import type { CambiosReasignacion, Parte, Pedido, Propuesta } from "@/dominio/tipos";
import { CabeceraPedido, Comparacion, comparacionDePropuesta, DiferenciaPrecio, TarjetaParte, TotalesPedido } from "@/componentes/DetallePedido";
import { AvisoError, AvisoExito, Boton, Campo, EnlaceBoton, Ficha, Monto, Vacio, estiloCampo } from "@/componentes/ui";
import { nombreProveedor } from "@/estado/consultas";
import { useDatos, useOperacion, useTienda } from "@/estado/Tienda";

export function PedidoCliente() {
  const { id } = useParams();
  const { entidades: e } = useDatos();
  const { actor } = useTienda();
  const location = useLocation();
  const [cancelada, setCancelada] = useState<{ parteId: string; mensaje: string } | null>(null);
  const aviso = (location.state as { aviso?: string } | null)?.aviso;
  const pedido = e.pedidos.find((p) => p.id === id && p.clienteId === actor?.clienteId);

  if (!pedido) {
    return (
      <Vacio titulo="No encontramos ese pedido.">
        <EnlaceBoton to="/mis-pedidos">Volver a mis pedidos</EnlaceBoton>
      </Vacio>
    );
  }
  const partes = partesDePedido(e, pedido.id);

  return (
    <div className="flex flex-col gap-4">
      <EnlaceBoton to="/mis-pedidos" variante="texto">
        ← Mis pedidos
      </EnlaceBoton>
      {aviso && <AvisoExito mensaje={aviso} />}
      <CabeceraPedido e={e} pedido={pedido} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">Partes del pedido</h2>
          {partes.map((p) => {
            const propuesta = e.propuestas.find((x) => x.registro.id === p.id && x.estado === "Pendiente" && x.tipo === "reasignacion");
            return (
              <TarjetaParte key={p.id} e={e} parte={p}>
                {propuesta ? (
                  <DecidirReasignacion parte={p} propuesta={propuesta} />
                ) : p.estado === "Pendiente" && !pedido.cancelacion ? (
                  <CancelarParte parte={p} pedido={pedido} onHecho={(mensaje) => setCancelada({ parteId: p.id, mensaje })} />
                ) : cancelada?.parteId === p.id ? (
                  <AvisoExito mensaje={cancelada.mensaje} />
                ) : null}
              </TarjetaParte>
            );
          })}
        </div>
        <div className="flex flex-col gap-4">
          <TotalesPedido e={e} pedido={pedido} />
          <CompartirPedido pedido={pedido} />
          {!pedido.cancelacion && !partes.some((p) => ESTADOS_CONSUMIDO.includes(p.estado)) && <CancelarPedido pedidoId={pedido.id} revision={pedido.revision} />}
        </div>
      </div>
    </div>
  );
}

function DecidirReasignacion({ parte, propuesta }: { parte: Parte; propuesta: Propuesta }) {
  const { entidades: e } = useDatos();
  const { hacer, error, exito, reintentar, puedeReintentar } = useOperacion();
  const [motivo, setMotivo] = useState("");
  const c = propuesta.cambios as CambiosReasignacion;
  const decidir = (decision: "Aceptada" | "Rechazada") =>
    hacer(
      "decidirPropuesta",
      { entidad: "propuesta", id: propuesta.id },
      { decision, motivo },
      null,
      decision === "Aceptada" ? "Aceptaste el cambio. El nuevo proveedor tiene que confirmar su parte." : "Rechazaste el cambio. La parte sigue rechazada.",
    );

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-ocre bg-ocre/10 p-3">
      <p className="font-semibold">Ventas te propone otro proveedor para esta parte. Revisá el cambio antes de aceptarlo.</p>
      <p className="text-sm">Motivo: {propuesta.motivo}</p>
      <Comparacion filas={comparacionDePropuesta(e, parte, propuesta)} />
      <DiferenciaPrecio antes={c.totalAnterior} despues={c.totalNuevo} />
      <Campo id={`m-${propuesta.id}`} etiqueta="Comentario (opcional)">
        <input id={`m-${propuesta.id}`} value={motivo} onChange={(ev) => setMotivo(ev.target.value)} className={estiloCampo} />
      </Campo>
      {error && <AvisoError mensaje={error} onReintentar={puedeReintentar ? reintentar : undefined} />}
      {exito && <AvisoExito mensaje={exito} />}
      <div className="flex flex-wrap gap-2">
        <Boton onClick={() => decidir("Aceptada")}>Aceptar el cambio</Boton>
        <Boton variante="peligro" onClick={() => decidir("Rechazada")}>
          Rechazar
        </Boton>
      </div>
    </div>
  );
}

function CancelarParte({ parte, pedido, onHecho }: { parte: Parte; pedido: Pedido; onHecho: (mensaje: string) => void }) {
  const { entidades: e } = useDatos();
  const { hacer, error, reintentar, puedeReintentar } = useOperacion();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const partes = partesDePedido(e, pedido.id);
  if (!partes.some((p) => p.id !== parte.id && p.estado !== "Cancelada"))
    return <p className="text-sm text-piedra">Es la única parte que queda. Si ya no la querés, usá «Cancelar pedido».</p>;

  const bruto = totalesDe(parte.lineas).bruto;
  const antes = totalPedido(pedido, partes).total;
  const mensaje = `Cancelaste la parte de ${nombreProveedor(e, parte.proveedorId)}. El total del pedido baja de ${formatearCLP(antes)} a ${formatearCLP(antes - bruto)}.`;
  const terminar = (r: ReturnType<typeof hacer>) => {
    if (r?.ok) onHecho(mensaje);
  };
  if (!abierto)
    return (
      <Boton variante="peligro" onClick={() => setAbierto(true)} aria-label={`Cancelar la parte de ${nombreProveedor(e, parte.proveedorId)}`}>
        Cancelar esta parte
      </Boton>
    );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        Se descuentan <Monto valor={bruto} /> del total y el resto del pedido sigue igual. El despacho no cambia. No se puede deshacer.
      </p>
      {pedido.pago && <p className="text-sm font-semibold text-ladrillo">El pedido ya figura pagado: la app no hace devoluciones, eso se arregla con el vivero.</p>}
      <Campo id={`cancelar-${parte.id}`} etiqueta="¿Por qué la cancelás?" ayuda="Ventas ve este motivo.">
        <input id={`cancelar-${parte.id}`} autoFocus value={motivo} onChange={(ev) => setMotivo(ev.target.value)} className={estiloCampo} />
      </Campo>
      {error && <AvisoError mensaje={error} onReintentar={puedeReintentar ? () => terminar(reintentar()) : undefined} />}
      <div className="flex flex-wrap gap-2">
        <Boton variante="peligro" onClick={() => terminar(hacer("cancelarParte", { entidad: "parte", id: parte.id }, { motivo }, parte.revision, mensaje))}>
          Confirmar cancelación
        </Boton>
        <Boton variante="secundario" onClick={() => setAbierto(false)}>
          Volver
        </Boton>
      </div>
    </div>
  );
}

/** Un enlace común a wa.me con el texto ya escrito: la app no envía nada, lo manda la persona. */
function CompartirPedido({ pedido }: { pedido: Pedido }) {
  const { entidades: e } = useDatos();
  const texto = resumenPedido(e, pedido);
  return (
    <Ficha>
      <h2 className="text-lg font-semibold">Compartir el resumen</h2>
      <p className="mt-1 mb-3 text-sm text-piedra">Abre WhatsApp con el texto escrito. Vos elegís a quién mandarlo.</p>
      <a
        href={enlaceWhatsApp(texto)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-salvia px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-monte"
      >
        Compartir por WhatsApp
      </a>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-monte">Ver el texto</summary>
        <p className="mt-2 rounded-md bg-arena p-3 break-words whitespace-pre-line">{texto}</p>
      </details>
    </Ficha>
  );
}

export function CancelarPedido({ pedidoId, revision }: { pedidoId: string; revision: number }) {
  const { hacer, error, exito, reintentar, puedeReintentar } = useOperacion();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  if (exito) return <AvisoExito mensaje={exito} />;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-monte/15 bg-white p-4">
      {!abierto ? (
        <Boton variante="peligro" onClick={() => setAbierto(true)}>
          Cancelar pedido
        </Boton>
      ) : (
        <>
          <p className="text-sm">Se libera el stock y el cupo que tenía reservado. No se puede deshacer.</p>
          <Campo id={`cancelar-${pedidoId}`} etiqueta="¿Por qué se cancela?">
            <input id={`cancelar-${pedidoId}`} value={motivo} onChange={(ev) => setMotivo(ev.target.value)} className={estiloCampo} />
          </Campo>
          {error && <AvisoError mensaje={error} onReintentar={puedeReintentar ? reintentar : undefined} />}
          <div className="flex flex-wrap gap-2">
            <Boton variante="peligro" onClick={() => hacer("cancelarPedido", { entidad: "pedido", id: pedidoId }, { motivo }, revision, "El pedido quedó cancelado.")}>
              Confirmar cancelación
            </Boton>
            <Boton variante="secundario" onClick={() => setAbierto(false)}>
              Volver
            </Boton>
          </div>
        </>
      )}
    </div>
  );
}
