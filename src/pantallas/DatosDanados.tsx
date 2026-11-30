import { useState } from "react";
import { guardar, restaurar } from "@/dominio/persistencia";
import { relojSistema } from "@/dominio/reloj";
import { crearSemilla } from "@/dominio/semilla";
import { AvisoError, Boton, Ficha } from "@/componentes/ui";
import { useTienda } from "@/estado/Tienda";

/** Se muestra si lo guardado en este navegador no pasa la validación. No se pisa nada sin confirmación. */
export function DatosDanados() {
  const { carga, adaptador, reemplazarEstado } = useTienda();
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problemas = carga.tipo === "danado" ? carga.problemas : [];

  const empezarDeCero = () => {
    const semilla = crearSemilla(relojSistema());
    const g = guardar(adaptador, semilla);
    if (!g.ok) setError(g.error);
    else reemplazarEstado(semilla);
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Ficha>
        <h1 className="text-2xl font-semibold">Los datos guardados no se pueden abrir</h1>
        <p className="mt-2">
          Lo que hay en este navegador está incompleto o no es coherente, así que no se cargó nada. No se restauró una parte ni se volvió a cargar la semilla por su cuenta.
        </p>
        <ul className="mt-3 list-disc pl-5 text-sm text-piedra">
          {problemas.slice(0, 8).map((p) => (
            <li key={p}>{p}</li>
          ))}
          {problemas.length > 8 && <li>Y {problemas.length - 8} problemas más.</li>}
        </ul>
        {error && (
          <div className="mt-3">
            <AvisoError mensaje={error} />
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-salvia bg-white px-4 text-sm font-semibold text-monte focus-within:outline-3 focus-within:outline-ocre">
            Restaurar desde un respaldo…
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={async (ev) => {
                const f = ev.target.files?.[0];
                ev.target.value = "";
                if (!f) return;
                const r = restaurar(adaptador, await f.text());
                if (r.ok) reemplazarEstado(r.estado);
                else setError(`Esa copia tampoco se puede restaurar: ${r.problemas.slice(0, 3).join(" ")}`);
              }}
            />
          </label>
          {!confirmando ? (
            <Boton variante="peligro" onClick={() => setConfirmando(true)}>
              Empezar de cero con los datos de ejemplo
            </Boton>
          ) : (
            <>
              <p className="w-full text-sm">Se reemplaza lo guardado por esta app (solo su clave) con los datos de ejemplo. ¿Seguimos?</p>
              <Boton variante="peligro" onClick={empezarDeCero}>
                Sí, empezar de cero
              </Boton>
              <Boton variante="secundario" onClick={() => setConfirmando(false)}>
                Volver
              </Boton>
            </>
          )}
        </div>
      </Ficha>
    </main>
  );
}
