import { useState } from "react";
import { NOMBRE_CATEGORIA } from "@/dominio/catalogo";
import { formatearPct } from "@/dominio/dinero";
import { formatearInstante } from "@/dominio/reloj";
import type { Categoria } from "@/dominio/tipos";
import { AvisoError, AvisoExito, Boton, Campo, Ficha, Titulo, estiloCampo } from "@/componentes/ui";
import { useDatos, useOperacion } from "@/estado/Tienda";

const CATEGORIAS: Categoria[] = ["planta", "insumo", "servicio"];

export function Comisiones() {
  const datos = useDatos();
  const e = datos.entidades;
  const cambios = datos.eventos.filter((ev) => ev.tipo === "ComisionCambiada").reverse();
  return (
    <div className="flex flex-col gap-5">
      <Titulo bajada="Porcentaje que se queda el vivero de cada parte de un proveedor asociado. Lo propio del vivero no paga comisión.">Comisiones</Titulo>
      <div className="grid gap-4 md:grid-cols-3">
        {CATEGORIAS.map((c) => (
          <EditarComision key={c} categoria={c} actual={e.configuracion.comisionesBps[c]} revision={e.configuracion.revision} />
        ))}
      </div>
      <p className="text-sm text-piedra">
        Un cambio rige para los pedidos nuevos. Cada línea ya confirmada conserva el porcentaje con el que se aceptó, así que las partes y liquidaciones anteriores no cambian.
      </p>
      <Ficha>
        <h2 className="text-lg font-semibold">Cambios registrados</h2>
        {cambios.length === 0 ? (
          <p className="mt-1 text-sm text-piedra">Todavía no se cambiaron los porcentajes del encargo (18%, 12% y 15%).</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {cambios.map((ev) => (
              <li key={ev.id}>
                {formatearInstante(ev.instante, e.configuracion.zonaHoraria)} · {ev.efecto}
              </li>
            ))}
          </ul>
        )}
      </Ficha>
    </div>
  );
}

function EditarComision({ categoria, actual, revision }: { categoria: Categoria; actual: number; revision: number }) {
  const op = useOperacion();
  const [valor, setValor] = useState(String(actual / 100));
  const bps = Math.round(Number(valor.replace(",", ".")) * 100);
  const valido = Number.isFinite(bps) && bps >= 0 && bps <= 10000 && bps !== actual;
  const id = `com-${categoria}`;
  return (
    <Ficha>
      <h2 className="text-lg font-semibold">{NOMBRE_CATEGORIA[categoria]}</h2>
      <p className="font-titulo text-3xl text-monte">{formatearPct(actual)}</p>
      <div className="mt-3 flex flex-col gap-2">
        <Campo id={id} etiqueta="Nuevo porcentaje">
          <input id={id} inputMode="decimal" value={valor} onChange={(ev) => setValor(ev.target.value)} className={estiloCampo} />
        </Campo>
        <Boton
          variante="secundario"
          disabled={!valido}
          onClick={() =>
            op.hacer("cambiarComision", { entidad: "configuracion", id: "configuracion" }, { categoria, bps }, revision, `${NOMBRE_CATEGORIA[categoria]}: ahora ${formatearPct(bps)} para pedidos nuevos.`)
          }
        >
          Guardar
        </Boton>
        {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
        {op.exito && <AvisoExito mensaje={op.exito} />}
      </div>
    </Ficha>
  );
}
