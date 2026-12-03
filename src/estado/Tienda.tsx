// Estado de la app para React. Toda escritura pasa por `ejecutar` (dominio/persistencia):
// primero se guarda y recién después se actualiza la pantalla. Si el guardado falla,
// la pantalla y el borrador quedan como estaban y la operación se puede reintentar
// con el mismo id.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cargar, CLAVE_APP, crearAdaptadorLocal, ejecutar, interpretar, type AdaptadorLocal, type Carga } from "@/dominio/persistencia";
import { relojSistema } from "@/dominio/reloj";
import { crearSemilla } from "@/dominio/semilla";
import type { Actor, Comando, EntidadRef, EstadoV2, FechaISO, TipoComando } from "@/dominio/tipos";

/** Línea del carrito (borrador de la clienta, solo en memoria de la pestaña). */
export interface LineaCarrito {
  ofertaId: string;
  cantidad: number;
  fechaServicio: FechaISO | null;
}

interface ValorTienda {
  carga: Carga;
  estado: EstadoV2 | null;
  actor: Actor | null;
  elegirActor(id: string | null): void;
  adaptador: AdaptadorLocal;
  /** Aplica y guarda un comando ya armado. */
  enviar(cmd: Comando): ReturnType<typeof ejecutar>;
  reemplazarEstado(estado: EstadoV2): void;
  carrito: LineaCarrito[];
  setCarrito(c: LineaCarrito[] | ((previo: LineaCarrito[]) => LineaCarrito[])): void;
  /** Herramienta de prueba: el próximo guardado falla de verdad (el adaptador lanza un error). */
  falloSimulado: boolean;
  simularFallo(activo: boolean): void;
}

const Contexto = createContext<ValorTienda | null>(null);
const CLAVE_SESION = `${CLAVE_APP}:rol`;
const CLAVE_CARRITO = `${CLAVE_APP}:carrito`;

/** Rol y carrito son de la pestaña. Si el navegador bloquea el guardado, siguen en memoria. */
const sesion = {
  leer(clave: string): string | null {
    try {
      return sessionStorage.getItem(clave);
    } catch {
      return null;
    }
  },
  escribir(clave: string, valor: string) {
    try {
      sessionStorage.setItem(clave, valor);
    } catch {
      // Sigue en memoria.
    }
  },
};

export function TiendaProvider({ children, adaptador: adaptadorInicial }: { children: ReactNode; adaptador?: AdaptadorLocal }) {
  const adaptador = useMemo(() => adaptadorInicial ?? crearAdaptadorLocal(), [adaptadorInicial]);
  const [carga, setCarga] = useState<Carga>(() => cargar(adaptador, () => crearSemilla(relojSistema())));
  const [estado, setEstado] = useState<EstadoV2 | null>(carga.tipo === "danado" ? null : carga.estado);
  const estadoRef = useRef(estado);
  useEffect(() => {
    estadoRef.current = estado;
  }, [estado]);
  const [actorId, setActorId] = useState<string | null>(() => sesion.leer(CLAVE_SESION));
  const [carrito, setCarrito] = useState<LineaCarrito[]>(() => {
    try {
      return JSON.parse(sesion.leer(CLAVE_CARRITO) ?? "[]") as LineaCarrito[];
    } catch {
      return [];
    }
  });
  // El carrito es un borrador de la pestaña: sobrevive a una recarga, pero no es dato del negocio.
  useEffect(() => {
    sesion.escribir(CLAVE_CARRITO, JSON.stringify(carrito));
  }, [carrito]);

  // Si otra pestaña guarda, se toma lo último guardado.
  useEffect(() => {
    const alCambiar = (ev: StorageEvent) => {
      if (ev.key !== CLAVE_APP || ev.newValue === null) return;
      const r = interpretar(ev.newValue);
      if (r.ok && (!estadoRef.current || r.estado.revision !== estadoRef.current.revision)) setEstado(r.estado);
    };
    window.addEventListener("storage", alCambiar);
    return () => window.removeEventListener("storage", alCambiar);
  }, []);

  const elegirActor = useCallback((id: string | null) => {
    sesion.escribir(CLAVE_SESION, id ?? "");
    setActorId(id);
    setCarrito([]);
  }, []);

  const [falloSimulado, setFalloSimulado] = useState(false);
  const simularFallo = useCallback(
    (activo: boolean) => {
      adaptador.simularFalloProximo(activo);
      setFalloSimulado(activo);
    },
    [adaptador],
  );

  const enviar = useCallback(
    (cmd: Comando) => {
      const actual = estadoRef.current;
      if (!actual) throw new Error("No hay datos cargados.");
      const r = ejecutar(actual, cmd, adaptador);
      // El fallo simulado se consume en el primer intento de guardado.
      setFalloSimulado(adaptador.falloSimuladoActivo());
      // Si falló el guardado, r.estado es el de partida: no cambia nada en pantalla.
      if (r.estado !== actual) {
        estadoRef.current = r.estado;
        setEstado(r.estado);
      }
      return r;
    },
    [adaptador],
  );

  const reemplazarEstado = useCallback((nuevo: EstadoV2) => {
    estadoRef.current = nuevo;
    setEstado(nuevo);
    setCarga({ tipo: "guardado", estado: nuevo, migrado: false, error: null });
  }, []);

  const actor = estado?.entidades.actores.find((a) => a.id === actorId) ?? null;

  return (
    <Contexto.Provider value={{ carga, estado, actor, elegirActor, adaptador, enviar, reemplazarEstado, carrito, setCarrito, falloSimulado, simularFallo }}>
      {children}
    </Contexto.Provider>
  );
}

export function useTienda(): ValorTienda {
  const v = useContext(Contexto);
  if (!v) throw new Error("useTienda fuera de TiendaProvider");
  return v;
}

/** Estado cargado (las pantallas solo se muestran cuando hay datos). */
export function useDatos(): EstadoV2 {
  const { estado } = useTienda();
  if (!estado) throw new Error("No hay datos cargados.");
  return estado;
}

function nuevoId(): string {
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Maneja una operación de pantalla: arma el comando, lo envía y guarda el resultado.
 * Si el guardado falla, conserva el MISMO comando (mismo id) para «Reintentar».
 */
export function useOperacion() {
  const { enviar, actor } = useTienda();
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<Comando | null>(null);

  const procesar = useCallback(
    (cmd: Comando, mensajeExito: string | ((creados: string[]) => string)) => {
      const r = enviar(cmd);
      if (r.resultado.ok) {
        setError(null);
        setPendiente(null);
        setExito(
          r.repetido
            ? "Esta operación ya estaba registrada con el mismo id y los mismos datos: no se aplicó dos veces."
            : typeof mensajeExito === "function"
              ? mensajeExito(r.resultado.creados)
              : mensajeExito,
        );
        return r.resultado;
      }
      setExito(null);
      setError(r.resultado.mensaje);
      setPendiente(r.resultado.codigo === "guardado-fallido" ? cmd : null);
      return r.resultado;
    },
    [enviar],
  );

  const ultimoExito = useRef<string | ((c: string[]) => string)>("");
  // Último comando enviado: si se manda exactamente lo mismo otra vez (doble clic), se reusa su id.
  const ultimo = useRef<{ firma: string; cmd: Comando } | null>(null);

  const hacer = useCallback(
    (
      tipo: TipoComando,
      entidad: EntidadRef,
      datos: Record<string, unknown>,
      revisionEsperada: number | null,
      mensajeExito: string | ((creados: string[]) => string),
    ) => {
      if (!actor) {
        setError("Elegí un rol en el inicio.");
        return null;
      }
      ultimoExito.current = mensajeExito;
      const firma = JSON.stringify({ tipo, entidad, actorId: actor.id, revisionEsperada, datos });
      const cmd: Comando =
        ultimo.current?.firma === firma
          ? ultimo.current.cmd
          : { id: nuevoId(), tipo, entidad, actorId: actor.id, instante: relojSistema(), revisionEsperada, datos };
      ultimo.current = { firma, cmd };
      return procesar(cmd, mensajeExito);
    },
    [actor, procesar],
  );

  const reintentar = useCallback(() => (pendiente ? procesar(pendiente, ultimoExito.current) : null), [pendiente, procesar]);
  const limpiar = useCallback(() => {
    setError(null);
    setExito(null);
    setPendiente(null);
  }, []);

  return { hacer, reintentar, limpiar, error, exito, puedeReintentar: pendiente !== null };
}
