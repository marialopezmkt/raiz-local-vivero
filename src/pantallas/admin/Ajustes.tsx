import { useState } from "react";
import { CLAVE_APP, guardar } from "@/dominio/persistencia";
import { relojSistema } from "@/dominio/reloj";
import { crearSemilla } from "@/dominio/semilla";
import { descargarArchivo } from "@/componentes/descargar";
import { AvisoError, AvisoExito, Boton, Ficha, Titulo } from "@/componentes/ui";
import { describirDatos } from "@/estado/consultas";
import { useDatos, useTienda } from "@/estado/Tienda";

export function Ajustes() {
  const estado = useDatos();
  const { falloSimulado, simularFallo } = useTienda();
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
      <Titulo bajada={`Todo se guarda en este navegador, en la clave «${CLAVE_APP}» de localStorage. La copia en JSON está en el pie de página.`}>Ajustes</Titulo>

      <Ficha>
        <h2 className="text-lg font-semibold">Datos actuales</h2>
        <p className="mt-1 text-sm">
          Formato v{estado.schemaVersion} · revisión <strong className="cifras">{estado.revision}</strong> · {describirDatos(estado)}
        </p>
        <RestaurarDatosDePrueba />
      </Ficha>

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
            Una copia en el formato viejo (v1: solo entidades) para probar la migración, y una copia con una referencia inexistente para comprobar que se rechaza entera. Se eligen con «Restaurar una copia…», en el pie.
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
      </Ficha>
    </div>
  );
}

function RestaurarDatosDePrueba() {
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
    setMensaje({ ok: true, texto: "Volviste a los datos de prueba del inicio." });
  };
  return (
    <div className="mt-4 flex flex-col gap-2 rounded-lg border border-monte/15 p-3">
      <p className="text-sm">Vuelve a armar los datos de prueba del inicio. Reemplaza solo lo que guardó esta app; no toca los datos de otras páginas.</p>
      {!confirmando ? (
        <div>
          <Boton variante="peligro" onClick={() => setConfirmando(true)}>
            Restaurar datos de prueba
          </Boton>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm">Se pierde lo que hiciste en este navegador. ¿Seguimos?</p>
          <Boton variante="peligro" onClick={reiniciar}>
            Sí, restaurar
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
