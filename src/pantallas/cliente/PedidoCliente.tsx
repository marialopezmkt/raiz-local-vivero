import { useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { partesDePedido } from "@/dominio/reglas";
import { ESTADOS_CONSUMIDO } from "@/dominio/transiciones";
import type { CambiosReasignacion, Parte, Propuesta } from "@/dominio/tipos";
import { CabeceraPedido, Comparacion, comparacionDePropuesta, DiferenciaPrecio, TarjetaParte, TotalesPedido } from "@/componentes/DetallePedido";
import { AvisoError, AvisoExito, Boton, Campo, EnlaceBoton, Vacio, estiloCampo } from "@/componentes/ui";
import { useDatos, useOperacion, useTienda } from "@/estado/Tienda";

export function PedidoCliente() {
  const { id } = useParams();
  const { entidades: e } = useDatos();
  const { actor } = useTienda();
  const location = useLocation();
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
                {propuesta && <DecidirReasignacion parte={p} propuesta={propuesta} />}
              </TarjetaParte>
            );
          })}
        </div>
        <div className="flex flex-col gap-4">
          <TotalesPedido e={e} pedido={pedido} />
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
