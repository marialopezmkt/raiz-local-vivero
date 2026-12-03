import { useState, type ChangeEvent } from "react";
import { interpretar, restaurar, type Interpretacion } from "@/dominio/persistencia";
import { describirDatos } from "@/estado/consultas";
import { useDatos, useTienda } from "@/estado/Tienda";
import { descargarArchivo } from "./descargar";
import { AvisoError, AvisoExito, Boton } from "./ui";

/** Va en el pie de todas las pantallas. La copia se revisa entera antes de pedir la confirmación. */
export function CopiaDatos() {
  const estado = useDatos();
  const { adaptador, reemplazarEstado } = useTienda();
  const [archivo, setArchivo] = useState<{ nombre: string; texto: string; lectura: Interpretacion } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  const elegir = async (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    setError(null);
    setExito(null);
    if (!f) return;
    const texto = await f.text();
    setArchivo({ nombre: f.name, texto, lectura: interpretar(texto) });
  };

  const confirmar = () => {
    if (!archivo) return;
    const r = restaurar(adaptador, archivo.texto);
    if (!r.ok) {
      setError(r.problemas.join(" "));
      return;
    }
    reemplazarEstado(r.estado);
    setExito(`Se restauró «${archivo.nombre}»${r.migrado ? " (migrada de v1 a v2, con los mismos ids y cantidades)" : ""}. Revisión ${r.estado.revision}: ${describirDatos(r.estado)}.`);
    setArchivo(null);
  };

  const exportar = () => descargarArchivo(`raiz-local-copia-rev${estado.revision}.json`, JSON.stringify(estado), "application/json");

  const lectura = archivo?.lectura;
  return (
    <section aria-label="Copia de los datos" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Boton variante="secundario" onClick={exportar}>
          Exportar copia JSON
        </Boton>
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-salvia bg-white px-4 text-sm font-semibold text-monte hover:bg-salvia/10 focus-within:outline-3 focus-within:outline-ocre">
          Restaurar una copia…
          <input type="file" accept="application/json,.json" onChange={elegir} className="sr-only" />
        </label>
      </div>
      <p className="text-xs">La copia se revisa entera antes de restaurar. Si algo no sirve, se rechaza completa y tus datos no cambian.</p>

      {archivo && lectura && (
        <div className="flex flex-col gap-2 rounded-lg border border-monte/20 bg-white p-3 text-sm text-tinta">
          <p className="font-semibold">{archivo.nombre}</p>
          {lectura.ok ? (
            <>
              <p>
                {lectura.migrado ? "Formato v1: se va a migrar a v2 (revisión 1, sin eventos ni comandos) conservando ids y cantidades." : `Formato v2, revisión ${lectura.estado.revision}.`} Trae{" "}
                {describirDatos(lectura.estado)}.
              </p>
              <p>Reemplaza los datos actuales (revisión {estado.revision}). Conviene exportar una copia antes.</p>
              <div className="flex flex-wrap gap-2">
                <Boton onClick={confirmar}>Sí, restaurar</Boton>
                <Boton variante="secundario" onClick={() => setArchivo(null)}>
                  Cancelar
                </Boton>
              </div>
            </>
          ) : (
            <div role="alert">
              <p className="font-semibold text-ladrillo">Esta copia no se puede restaurar. No se cambió nada: tus datos siguen en la revisión {estado.revision}.</p>
              <ul className="mt-1 list-disc pl-5">
                {lectura.problemas.slice(0, 6).map((p) => (
                  <li key={p}>{p}</li>
                ))}
                {lectura.problemas.length > 6 && <li>Y {lectura.problemas.length - 6} problemas más.</li>}
              </ul>
            </div>
          )}
        </div>
      )}
      {error && <AvisoError mensaje={error} />}
      {exito && <AvisoExito mensaje={exito} />}
    </section>
  );
}
