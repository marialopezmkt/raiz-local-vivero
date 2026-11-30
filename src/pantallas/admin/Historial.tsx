import { useState } from "react";
import { ListaComandos, ListaEventos } from "@/componentes/Historial";
import { Ficha, Titulo, Vacio } from "@/componentes/ui";
import { useDatos } from "@/estado/Tienda";

const POR_PAGINA = 30;

export function Historial() {
  const estado = useDatos();
  const e = estado.entidades;
  const [vista, setVista] = useState<"comandos" | "eventos">("comandos");
  const [cuantos, setCuantos] = useState(POR_PAGINA);
  const comandos = [...estado.comandos].reverse();
  const eventos = [...estado.eventos].reverse();
  const lista = vista === "comandos" ? comandos : eventos;

  return (
    <div className="flex flex-col gap-4">
      <Titulo bajada="Cada operación queda registrada con quién la hizo, cuándo, sobre qué revisión y qué cambió. Nada se reescribe.">Historial</Titulo>
      <Ficha>
        <p className="text-sm">
          Revisión actual de los datos: <strong className="cifras">{estado.revision}</strong> · {estado.comandos.length} comandos · {estado.eventos.length} eventos · formato v{estado.schemaVersion}
        </p>
        <p className="mt-1 text-xs text-piedra">
          Los datos de ejemplo traen solo los 6 comandos del alcance reforzado (5 aplicados y 1 rechazado) con sus eventos; el resto de la historia de la semilla está en las fichas, no en este registro.
        </p>
      </Ficha>
      <div role="tablist" aria-label="Qué ver" className="flex gap-2">
        {(["comandos", "eventos"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={vista === v}
            onClick={() => {
              setVista(v);
              setCuantos(POR_PAGINA);
            }}
            className={`min-h-11 rounded-md px-4 text-sm font-semibold ${vista === v ? "bg-monte text-arena" : "border border-monte/20 bg-white text-monte"}`}
          >
            {v === "comandos" ? `Comandos (${comandos.length})` : `Eventos (${eventos.length})`}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <Vacio titulo="Todavía no hay registros." />
      ) : vista === "comandos" ? (
        <ListaComandos e={e} comandos={comandos.slice(0, cuantos)} conPruebas />
      ) : (
        <ListaEventos e={e} eventos={eventos.slice(0, cuantos)} />
      )}
      {lista.length > cuantos && (
        <button type="button" onClick={() => setCuantos(cuantos + POR_PAGINA)} className="min-h-11 self-start rounded-lg border border-monte/30 bg-white px-4 text-sm font-semibold text-monte">
          Mostrar más ({lista.length - cuantos} restantes)
        </button>
      )}
    </div>
  );
}
