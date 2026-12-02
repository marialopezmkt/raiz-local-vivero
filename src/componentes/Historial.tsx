// Piezas para mostrar comandos y eventos (trazabilidad).
import { useState } from "react";
import { formatearInstante } from "@/dominio/reloj";
import type { Comando, ComandoAplicado, Entidades, Evento, TipoComando } from "@/dominio/tipos";
import { nombreActor } from "@/estado/consultas";
import { useTienda } from "@/estado/Tienda";

export const NOMBRE_COMANDO: Record<TipoComando, string> = {
  crearPedido: "Crear pedido",
  confirmarParte: "Confirmar parte",
  rechazarParte: "Rechazar parte",
  marcarLista: "Marcar lista",
  marcarRealizada: "Marcar realizada",
  marcarEntregada: "Marcar entregada",
  marcarPagado: "Marcar pagado",
  cancelarPedido: "Cancelar pedido",
  cancelarParte: "Cancelar parte",
  proponerReasignacion: "Proponer reasignación",
  proponerAjuste: "Proponer ajuste",
  decidirPropuesta: "Decidir propuesta",
  cambiarPrecioOferta: "Cambiar precio",
  ingresarStock: "Mover stock",
  cambiarCupoSemanal: "Cambiar cupo",
  crearOferta: "Agregar oferta",
  cambiarPausaOferta: "Pausar o reactivar oferta",
  cambiarComision: "Cambiar comisión",
  crearProveedor: "Agregar proveedor",
  editarProveedor: "Editar proveedor",
  confirmarLiquidacion: "Confirmar liquidación",
};

export function ListaEventos({ e, eventos }: { e: Entidades; eventos: Evento[] }) {
  const zona = e.configuracion.zonaHoraria;
  return (
    <ol className="flex flex-col gap-2">
      {eventos.map((ev) => (
        <li key={ev.id} className="rounded-md border border-monte/10 bg-white p-2 text-sm">
          <p className="flex flex-wrap gap-x-2 text-xs text-piedra">
            <span>{formatearInstante(ev.instante, zona)}</span>
            <span>· {ev.id}</span>
            <span>· {ev.entidad.entidad} {ev.entidad.id}</span>
            <span>· comando {ev.comandoId}</span>
          </p>
          <p className="font-semibold">
            {ev.tipo}
            {(ev.estadoAnterior || ev.estadoNuevo) && (
              <span className="font-normal">
                {" "}
                · {ev.estadoAnterior ?? "—"} → {ev.estadoNuevo ?? "—"}
              </span>
            )}
          </p>
          <p>{ev.efecto}</p>
          {ev.motivo && <p className="text-piedra">Motivo: {ev.motivo}</p>}
        </li>
      ))}
    </ol>
  );
}

export function ListaComandos({ e, comandos, conPruebas = false }: { e: Entidades; comandos: ComandoAplicado[]; conPruebas?: boolean }) {
  const zona = e.configuracion.zonaHoraria;
  return (
    <ol className="flex flex-col gap-2">
      {comandos.map((c) => (
        <li key={c.id} className={`rounded-md border p-2 text-sm ${c.resultado.ok ? "border-monte/10 bg-white" : "border-terracota/40 bg-terracota/5"}`}>
          <p className="flex flex-wrap gap-x-2 text-xs text-piedra">
            <span>{formatearInstante(c.instante, zona)}</span>
            <span>· {c.id}</span>
            <span>· {nombreActor(e, c.actorId)}</span>
            <span>
              · {c.entidad.entidad} {c.entidad.id}
            </span>
            <span>· revisión esperada {c.revisionEsperada ?? "—"}</span>
          </p>
          <p className="font-semibold">{NOMBRE_COMANDO[c.tipo]}</p>
          {c.resultado.ok ? (
            <p className="text-monte">
              Aplicado · revisión {c.resultado.revision} · {c.resultado.eventos.length} evento{c.resultado.eventos.length === 1 ? "" : "s"}
            </p>
          ) : (
            <p className="text-ladrillo">Rechazado sin cambios: {c.resultado.mensaje}</p>
          )}
          {conPruebas && c.resultado.ok && <PruebaIdempotencia comando={c} />}
        </li>
      ))}
    </ol>
  );
}

/**
 * Herramienta de prueba (criterio 11): reenvía un comando ya aplicado con el mismo id.
 * Con los mismos datos debe dar un solo efecto y el mismo resultado; con otros datos,
 * rechazo sin escrituras.
 */
function PruebaIdempotencia({ comando }: { comando: ComandoAplicado }) {
  const { enviar } = useTienda();
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const original: Comando = {
    id: comando.id,
    tipo: comando.tipo,
    entidad: comando.entidad,
    actorId: comando.actorId,
    instante: comando.instante,
    revisionEsperada: comando.revisionEsperada,
    datos: comando.datos,
  };
  const probar = (cmd: Comando, otros: boolean) => {
    const r = enviar(cmd);
    const revision = r.estado.revision;
    if (r.repetido && r.resultado.ok)
      setMensaje({ ok: true, texto: `Mismo id y mismos datos: no hubo un segundo efecto. Devolvió el mismo resultado (revisión ${r.resultado.revision}); los datos siguen en la revisión ${revision}.` });
    else if (!r.resultado.ok)
      // Con otros datos, el rechazo es justo lo esperado.
      setMensaje({ ok: otros, texto: `${otros ? "Mismo id con otros datos: rechazado. " : ""}${r.resultado.mensaje} Los datos siguen en la revisión ${revision}.` });
    else setMensaje({ ok: false, texto: "Se aplicó de nuevo: esto no debería pasar." });
  };
  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => probar(original, false)} className="min-h-11 rounded-md border border-monte/30 bg-white px-3 text-xs font-semibold text-monte">
          Prueba: reenviar igual
        </button>
        <button
          type="button"
          onClick={() => probar({ ...original, datos: { ...original.datos, prueba: "datos distintos" } }, true)}
          className="min-h-11 rounded-md border border-monte/30 bg-white px-3 text-xs font-semibold text-monte"
        >
          Prueba: reenviar con otros datos
        </button>
      </div>
      {mensaje && (
        <p role="status" className={`rounded-md p-2 text-xs ${mensaje.ok ? "bg-salvia/10 text-monte" : "bg-terracota/10 text-ladrillo"}`}>
          {mensaje.texto}
        </p>
      )}
    </div>
  );
}
