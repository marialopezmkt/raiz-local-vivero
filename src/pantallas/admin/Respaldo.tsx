import { useState, type ChangeEvent } from "react";
import { CLAVE_APP, guardar, interpretar, restaurar, type Interpretacion } from "@/dominio/persistencia";
import { relojSistema } from "@/dominio/reloj";
import { crearSemilla } from "@/dominio/semilla";
import type { EstadoV2 } from "@/dominio/tipos";
import { descargarArchivo } from "@/componentes/descargar";
import { AvisoError, AvisoExito, Boton, Ficha, Titulo } from "@/componentes/ui";
import { useDatos, useTienda } from "@/estado/Tienda";

function resumen(estado: EstadoV2): string {
  const e = estado.entidades;
  return `${e.pedidos.length} pedidos, ${e.partes.length} partes, ${e.liquidaciones.length} liquidaciones, ${estado.comandos.length} comandos`;
}

export function Respaldo() {
  const estado = useDatos();
  const { falloSimulado, simularFallo } = useTienda();
  const json = JSON.stringify(estado);

  const exportar = () => descargarArchivo(`raiz-local-respaldo-rev${estado.revision}.json`, json, "application/json");
  // Copias de prueba para comprobar la migración y el rechazo de copias inválidas.
  const exportarV1 = () =>
    descargarArchivo(`raiz-local-prueba-v1.json`, JSON.stringify({ schemaVersion: 1, entidades: estado.entidades }), "application/json");
  const exportarInvalida = () => {
    const copia = structuredClone(estado);
    copia.entidades.partes[0].pedidoId = "ped-que-no-existe";
    descargarArchivo(`raiz-local-prueba-invalida.json`, JSON.stringify(copia), "application/json");
  };

  return (
    <div className="flex flex-col gap-5">
      <Titulo bajada={`Todo se guarda en este navegador, en la clave «${CLAVE_APP}» de localStorage. Restaurar solo toca esa clave.`}>Respaldo</Titulo>

      <Ficha>
        <h2 className="text-lg font-semibold">Datos actuales</h2>
        <p className="mt-1 text-sm">
          Formato v{estado.schemaVersion} · revisión <strong className="cifras">{estado.revision}</strong> · {resumen(estado)} · {Math.round(json.length / 1024)} KB
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Boton onClick={exportar}>Descargar respaldo (JSON)</Boton>
        </div>
      </Ficha>

      <Restaurar />

      <Ficha>
        <h2 className="text-lg font-semibold">Herramientas de prueba</h2>
        <p className="mt-1 text-sm text-piedra">Para comprobar qué pasa cuando algo sale mal. No hacen falta para usar la app.</p>

        <div className="mt-4 flex flex-col gap-2 rounded-lg border border-terracota/40 p-3">
          <p className="font-semibold">Simular fallo del próximo guardado</p>
          <p className="text-sm">
            El próximo guardado falla de verdad (el adaptador de localStorage lanza un error). Vas a ver el aviso, lo que estabas haciendo queda como estaba y «Reintentar» guarda una sola vez.
          </p>
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={falloSimulado} onChange={(ev) => simularFallo(ev.target.checked)} className="size-5 accent-terracota" />
            {falloSimulado ? "Activo: el próximo guardado va a fallar" : "Inactivo"}
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-2 rounded-lg border border-monte/15 p-3">
          <p className="font-semibold">Copias de prueba</p>
          <p className="text-sm">
            Una copia en el formato viejo (v1: solo entidades) para probar la migración, y una copia con una referencia inexistente para comprobar que se rechaza entera.
          </p>
          <div className="flex flex-wrap gap-2">
            <Boton variante="secundario" onClick={exportarV1}>
              Descargar copia v1
            </Boton>
            <Boton variante="secundario" onClick={exportarInvalida}>
              Descargar copia inválida
            </Boton>
          </div>
        </div>

        <ReiniciarSemilla />
      </Ficha>
    </div>
  );
}

function Restaurar() {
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
    setExito(`Se restauró «${archivo.nombre}»${r.migrado ? " (migrada de v1 a v2, con los mismos ids y cantidades)" : ""}. Revisión ${r.estado.revision}: ${resumen(r.estado)}.`);
    setArchivo(null);
  };

  const lectura = archivo?.lectura;
  return (
    <Ficha>
      <h2 className="text-lg font-semibold">Restaurar una copia</h2>
      <p className="mt-1 text-sm text-piedra">
        Se revisa la copia entera antes de tocar nada: si está cortada, tiene ids repetidos o referencias que no existen, se rechaza completa. No se restaura una parte ni se vuelven a cargar los datos de ejemplo.
      </p>
      <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-salvia bg-white px-4 text-sm font-semibold text-monte hover:bg-salvia/10 focus-within:outline-3 focus-within:outline-ocre">
        Elegir archivo JSON…
        <input type="file" accept="application/json,.json" onChange={elegir} className="sr-only" />
      </label>

      {archivo && lectura && (
        <div className="mt-3 flex flex-col gap-2 rounded-lg bg-arena p-3 text-sm">
          <p className="font-semibold">{archivo.nombre}</p>
          {lectura.ok ? (
            <>
              <p>
                {lectura.migrado ? "Formato v1: se va a migrar a v2 (revisión 1, sin eventos ni comandos) conservando ids y cantidades." : `Formato v2, revisión ${lectura.estado.revision}.`} Trae{" "}
                {resumen(lectura.estado)}.
              </p>
              <p>Reemplaza los datos actuales (revisión {estado.revision}). Conviene descargar un respaldo antes.</p>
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
      {error && (
        <div className="mt-3">
          <AvisoError mensaje={error} />
        </div>
      )}
      {exito && (
        <div className="mt-3">
          <AvisoExito mensaje={exito} />
        </div>
      )}
    </Ficha>
  );
}

function ReiniciarSemilla() {
  const { adaptador, reemplazarEstado, setCarrito } = useTienda();
  const [confirmando, setConfirmando] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const reiniciar = () => {
    const semilla = crearSemilla(relojSistema());
    const g = guardar(adaptador, semilla);
    setConfirmando(false);
    if (!g.ok) {
      setMensaje({ ok: false, texto: g.error });
      return;
    }
    reemplazarEstado(semilla);
    setCarrito([]);
    setMensaje({ ok: true, texto: "Volviste a los datos de ejemplo del inicio." });
  };
  return (
    <div className="mt-4 flex flex-col gap-2 rounded-lg border border-monte/15 p-3">
      <p className="font-semibold">Volver a los datos de ejemplo</p>
      <p className="text-sm">Reemplaza todo lo guardado por esta app con los datos de ejemplo recién armados.</p>
      {!confirmando ? (
        <div>
          <Boton variante="peligro" onClick={() => setConfirmando(true)}>
            Reiniciar datos de ejemplo
          </Boton>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm">Se pierde lo que hiciste en este navegador. ¿Seguimos?</p>
          <Boton variante="peligro" onClick={reiniciar}>
            Sí, reiniciar
          </Boton>
          <Boton variante="secundario" onClick={() => setConfirmando(false)}>
            Volver
          </Boton>
        </div>
      )}
      {mensaje && (mensaje.ok ? <AvisoExito mensaje={mensaje.texto} /> : <AvisoError mensaje={mensaje.texto} />)}
    </div>
  );
}
