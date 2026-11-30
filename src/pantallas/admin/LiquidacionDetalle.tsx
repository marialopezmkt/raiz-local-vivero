import { useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { conciliarLiquidacion } from "@/dominio/conciliacion";
import { formatearCLP } from "@/dominio/dinero";
import { ajustesDe, csvLiquidacion, netoConAjustes, revisionLiquidacion } from "@/dominio/liquidacion";
import { formatearInstante, nombrePeriodo } from "@/dominio/reloj";
import type { CambiosAjuste } from "@/dominio/tipos";
import { AvisoError, AvisoExito, Boton, Campo, ChipPropuesta, EnlaceBoton, Ficha, FilaMonto, Monto, Vacio, estiloCampo } from "@/componentes/ui";
import { nombreActor, nombreProveedor } from "@/estado/consultas";
import { useDatos, useOperacion, useTienda } from "@/estado/Tienda";
import { descargarArchivo } from "@/componentes/descargar";
import { TablaLineas } from "./Liquidaciones";

export function LiquidacionDetalle() {
  const { id } = useParams();
  const { entidades: e } = useDatos();
  const location = useLocation();
  const aviso = (location.state as { aviso?: string } | null)?.aviso;
  const liq = e.liquidaciones.find((l) => l.id === id);
  if (!liq) {
    return (
      <Vacio titulo="No encontramos esa liquidación.">
        <EnlaceBoton to="/admin/liquidaciones">Volver</EnlaceBoton>
      </Vacio>
    );
  }
  const zona = e.configuracion.zonaHoraria;
  const ajustes = ajustesDe(e, liq.id);
  const numeroPedido = (pid: string) => e.pedidos.find((p) => p.id === pid)?.numero;

  // BOM para que Excel reconozca los acentos.
  const descargar = () =>
    descargarArchivo(`liquidacion-${liq.numero}-${liq.proveedorId}-${liq.periodo}.csv`, "﻿" + csvLiquidacion(e, liq), "text/csv;charset=utf-8");

  return (
    <div className="flex flex-col gap-4">
      <EnlaceBoton to="/admin/liquidaciones" variante="texto">
        ← Liquidaciones
      </EnlaceBoton>
      {aviso && <AvisoExito mensaje={aviso} />}
      <Ficha>
        <h1 className="text-2xl font-semibold sm:text-3xl">Liquidación N.º {liq.numero}</h1>
        <p className="mt-1 text-piedra">
          {nombreProveedor(e, liq.proveedorId)} · {nombrePeriodo(liq.periodo)} · confirmada el {formatearInstante(liq.confirmada, zona)} por {nombreActor(e, liq.actorId)}
        </p>
        <p className="mt-1 text-sm">Cerrada: sus partes están Liquidadas y no se editan. Las correcciones se hacen con ajustes vinculados.</p>
        <div className="mt-4">
          <TablaLineas lineas={liq.lineas} numeroPedido={numeroPedido} />
        </div>
        <div className="mt-3 flex max-w-sm flex-col gap-1 sm:ml-auto">
          <FilaMonto etiqueta="Bruto" valor={<Monto valor={liq.bruto} />} />
          <FilaMonto etiqueta="Comisión del vivero" valor={<>−<Monto valor={liq.comision} /></>} />
          <FilaMonto etiqueta="Neto cerrado" valor={<Monto valor={liq.neto} />} fuerte />
          {ajustes.map((a) => (
            <FilaMonto key={a.id} etiqueta={`Ajuste ${a.id}: ${a.motivo}`} valor={<Monto valor={a.monto} />} />
          ))}
          {ajustes.length > 0 && <FilaMonto etiqueta="Neto con ajustes" valor={<Monto valor={netoConAjustes(e, liq)} />} fuerte />}
        </div>
        <div className="mt-4">
          <Boton variante="secundario" onClick={descargar}>
            Descargar CSV
          </Boton>
        </div>
      </Ficha>

      <Conciliacion liquidacionId={liq.id} />
      <Ajustes liquidacionId={liq.id} />
    </div>
  );
}

function Conciliacion({ liquidacionId }: { liquidacionId: string }) {
  const { entidades: e } = useDatos();
  const liq = e.liquidaciones.find((l) => l.id === liquidacionId)!;
  const chequeos = conciliarLiquidacion(e, liq);
  const fallas = chequeos.filter((c) => !c.coincide);
  return (
    <Ficha>
      <h2 className="text-lg font-semibold">Conciliación</h2>
      <p className={`mt-1 text-sm font-semibold ${fallas.length ? "text-ladrillo" : "text-monte"}`}>
        {fallas.length === 0 ? "✓ La ficha coincide con la suma de sus líneas, con las partes liquidadas y con el CSV." : `✗ Hay ${fallas.length} diferencias.`}
      </p>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-semibold text-monte">Ver cada comprobación ({chequeos.length})</summary>
        <ul className="mt-2 flex flex-col gap-1">
          {chequeos.map((c) => (
            <li key={c.nombre} className={c.coincide ? "" : "text-ladrillo"}>
              {c.coincide ? "✓" : "✗"} {c.nombre}: {typeof c.esperado === "number" ? formatearCLP(c.esperado) : c.esperado}
              {!c.coincide && ` (obtenido ${typeof c.obtenido === "number" ? formatearCLP(c.obtenido) : c.obtenido})`}
            </li>
          ))}
        </ul>
      </details>
    </Ficha>
  );
}

function Ajustes({ liquidacionId }: { liquidacionId: string }) {
  const { entidades: e } = useDatos();
  const { actor } = useTienda();
  const zona = e.configuracion.zonaHoraria;
  const propuestas = e.propuestas.filter((p) => p.registro.id === liquidacionId).reverse();
  const nueva = useOperacion();
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const n = Math.trunc(Number(monto));

  return (
    <Ficha>
      <h2 className="text-lg font-semibold">Ajustes</h2>
      <p className="mt-1 text-sm text-piedra">
        Una corrección no reescribe la liquidación: se propone un ajuste, lo autoriza otra persona de Administración y queda vinculado.
      </p>

      {propuestas.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {propuestas.map((p) => (
            <li key={p.id} className="rounded-lg border border-monte/15 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <ChipPropuesta estado={p.estado} />
                <span className="font-semibold">
                  <Monto valor={(p.cambios as CambiosAjuste).monto} />
                </span>
              </div>
              <p className="mt-1">{p.motivo}</p>
              <p className="text-xs text-piedra">
                Propuso {nombreActor(e, p.creadorId)} el {formatearInstante(p.creada, zona)}
                {p.decisorId && ` · decidió ${nombreActor(e, p.decisorId)} el ${formatearInstante(p.decidida!, zona)}`}
              </p>
              {p.estado === "Pendiente" && <DecidirAjuste propuestaId={p.id} creadorId={p.creadorId} actorId={actor?.id ?? ""} />}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-2 rounded-lg bg-arena p-3">
        <p className="text-sm font-semibold">Proponer un ajuste</p>
        <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <Campo id="aj-monto" etiqueta="Monto (CLP)" ayuda="Negativo si se pagó de más.">
            <input id="aj-monto" type="number" inputMode="numeric" value={monto} onChange={(ev) => setMonto(ev.target.value)} className={estiloCampo} />
          </Campo>
          <Campo id="aj-motivo" etiqueta="Motivo">
            <input id="aj-motivo" value={motivo} onChange={(ev) => setMotivo(ev.target.value)} className={estiloCampo} />
          </Campo>
        </div>
        {nueva.error && <AvisoError mensaje={nueva.error} onReintentar={nueva.puedeReintentar ? nueva.reintentar : undefined} />}
        {nueva.exito && <AvisoExito mensaje={nueva.exito} />}
        <div>
          <Boton
            variante="secundario"
            disabled={!n}
            onClick={() => {
              const r = nueva.hacer(
                "proponerAjuste",
                { entidad: "liquidacion", id: liquidacionId },
                { monto: n, motivo },
                revisionLiquidacion(e, liquidacionId),
                "Ajuste propuesto. Lo tiene que autorizar otra persona de Administración.",
              );
              if (r?.ok) {
                setMonto("");
                setMotivo("");
              }
            }}
          >
            Proponer ajuste
          </Boton>
        </div>
      </div>
    </Ficha>
  );
}

function DecidirAjuste({ propuestaId, creadorId, actorId }: { propuestaId: string; creadorId: string; actorId: string }) {
  const { entidades: e } = useDatos();
  const op = useOperacion();
  const mismo = creadorId === actorId;
  const otro = e.actores.find((a) => a.rol === "admin" && a.id !== creadorId);
  const decidir = (decision: "Aceptada" | "Rechazada") =>
    op.hacer("decidirPropuesta", { entidad: "propuesta", id: propuestaId }, { decision }, null, decision === "Aceptada" ? "Ajuste autorizado y vinculado a la liquidación." : "Ajuste rechazado.");
  return (
    <div className="mt-2 flex flex-col gap-2">
      {mismo && (
        <p className="text-xs text-ladrillo">
          Este ajuste lo propusiste vos: lo tiene que revisar otra persona{otro ? ` (entrá como ${otro.nombre} desde «Cambiar rol»)` : ""}.
        </p>
      )}
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />}
      {op.exito && <AvisoExito mensaje={op.exito} />}
      <div className="flex flex-wrap gap-2">
        <Boton onClick={() => decidir("Aceptada")}>Autorizar</Boton>
        <Boton variante="peligro" onClick={() => decidir("Rechazada")}>
          Rechazar
        </Boton>
      </div>
    </div>
  );
}
