// Detalle de un pedido con sus partes. Lo usan Cliente y Ventas, cada uno con sus acciones.
import type { ReactNode } from "react";
import { NOMBRE_REGION, SEDES } from "@/dominio/catalogo";
import { formatearPct } from "@/dominio/dinero";
import { estadoPedido, partesDePedido, subtotalLinea, totalesDe, totalPedido } from "@/dominio/reglas";
import { formatearFecha, formatearInstante } from "@/dominio/reloj";
import { ESTADOS_SIN_COBRO } from "@/dominio/transiciones";
import type { CambiosReasignacion, Entidades, Parte, Pedido, Propuesta } from "@/dominio/tipos";
import { contar, nombreActor, nombreCliente, nombreProveedor } from "@/estado/consultas";
import { ChipPago, ChipParte, ChipPedido, ChipPropuesta, Ficha, FilaMonto, FRASE_PARTE, Monto } from "./ui";

export function describirEntrega(pedido: Pedido): string {
  const en = pedido.entrega;
  if (en.modo === "retiro") return `Retiro en ${SEDES.find((s) => s.id === en.sedeId)?.nombre ?? en.sedeId}`;
  return `Despacho a ${en.direccion}, ${en.comuna} (${NOMBRE_REGION[en.region]})`;
}

export function CabeceraPedido({ e, pedido, children }: { e: Entidades; pedido: Pedido; children?: ReactNode }) {
  const partes = partesDePedido(e, pedido.id);
  const zona = e.configuracion.zonaHoraria;
  return (
    <Ficha>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-2xl font-semibold sm:text-3xl">Pedido N.º {pedido.numero}</h1>
        <ChipPedido estado={estadoPedido(pedido, partes)} />
        <ChipPago pagado={pedido.pago !== null} />
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-piedra">Cliente: </dt>
          <dd className="inline">{nombreCliente(e, pedido.clienteId)}</dd>
        </div>
        <div>
          <dt className="inline text-piedra">Enviado: </dt>
          <dd className="inline">{formatearInstante(pedido.creado, zona)}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="inline text-piedra">Entrega: </dt>
          <dd className="inline">{describirEntrega(pedido)}</dd>
        </div>
        {pedido.pago && (
          <div className="sm:col-span-2">
            <dt className="inline text-piedra">Pago marcado: </dt>
            <dd className="inline">
              {formatearInstante(pedido.pago.instante, zona)} por {nombreActor(e, pedido.pago.actorId)}
            </dd>
          </div>
        )}
        {pedido.cancelacion && (
          <div className="sm:col-span-2">
            <dt className="inline text-piedra">Cancelado: </dt>
            <dd className="inline">
              {formatearInstante(pedido.cancelacion.instante, zona)} — «{pedido.cancelacion.motivo}»
            </dd>
          </div>
        )}
      </dl>
      {children}
    </Ficha>
  );
}

export function TotalesPedido({ e, pedido }: { e: Entidades; pedido: Pedido }) {
  const partes = partesDePedido(e, pedido.id);
  const t = totalPedido(pedido, partes);
  const rechazadas = partes.filter((p) => p.estado === "Rechazada");
  const canceladas = partes.filter((p) => p.estado === "Cancelada");
  return (
    <Ficha>
      <h2 className="mb-2 text-lg font-semibold">Total del pedido</h2>
      <div className="flex flex-col gap-1">
        {partes
          .filter((p) => !ESTADOS_SIN_COBRO.includes(p.estado))
          .map((p) => (
            <FilaMonto key={p.id} etiqueta={`Parte ${p.id.split("-").at(-1)}: ${nombreProveedor(e, p.proveedorId)}`} valor={<Monto valor={totalesDe(p.lineas).bruto} />} />
          ))}
        <FilaMonto etiqueta="Suma de las partes" valor={<Monto valor={t.partes} />} />
        <FilaMonto etiqueta="Despacho" valor={t.despacho === 0 ? "Gratis" : <Monto valor={t.despacho} />} />
        <FilaMonto etiqueta="Total" valor={<Monto valor={t.total} />} fuerte />
      </div>
      {rechazadas.length > 0 && (
        <p className="mt-2 text-xs text-piedra">
          {rechazadas.length === 1 ? "La parte rechazada no se cobra" : "Las partes rechazadas no se cobran"} mientras no se reasigne.
        </p>
      )}
      {canceladas.length > 0 && (
        <p className="mt-2 text-xs text-piedra">
          {canceladas.length === 1 ? "La parte cancelada no se cobra" : "Las partes canceladas no se cobran"}. El despacho no cambia: es el que se calculó al enviar el pedido.
        </p>
      )}
    </Ficha>
  );
}

/** Si la oferta cambió de precio después, la línea avisa que conserva el precio con el que se aceptó. */
function PrecioCongelado({ e, ofertaId, version }: { e: Entidades; ofertaId: string; version: number }) {
  const oferta = e.ofertas.find((o) => o.id === ofertaId);
  if (!oferta) return null;
  const vigente = oferta.versiones[oferta.versiones.length - 1];
  if (vigente.version === version) return null;
  return (
    <span className="block text-xs font-semibold text-monte">
      Precio congelado (versión {version} de la oferta). Hoy la oferta cuesta <Monto valor={vigente.precio} /> (versión {vigente.version}).
    </span>
  );
}

/** Tabla «antes / propuesta» de una reasignación. */
export function Comparacion({ filas }: { filas: { etiqueta: string; antes: ReactNode; despues: ReactNode }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs sm:text-sm">
        <thead>
          <tr className="text-left text-xs text-piedra">
            <th scope="col" className="py-1 pr-2 font-semibold"></th>
            <th scope="col" className="py-1 pr-2 font-semibold">Antes</th>
            <th scope="col" className="py-1 font-semibold">Propuesta</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.etiqueta} className="border-t border-monte/10 align-top">
              <th scope="row" className="py-1.5 pr-2 text-left font-semibold">
                {f.etiqueta}
              </th>
              <td className="py-1.5 pr-2">{f.antes}</td>
              <td className="py-1.5">{f.despues}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function comparacionDePropuesta(e: Entidades, parte: Parte, prop: Propuesta) {
  const c = prop.cambios as CambiosReasignacion;
  const antes = prop.estado === "Aceptada" ? (parte.historial.find((h) => h.propuestaId === prop.id) ?? parte) : parte;
  const nombres = (ids: string[]) => ids.map((id) => e.ofertas.find((o) => o.id === id)?.nombre ?? id).join(", ");
  const plazo = (ids: string[]) => Math.max(...ids.map((id) => e.ofertas.find((o) => o.id === id)?.plazoDias ?? 0));
  const idsAntes = antes.lineas.map((l) => l.ofertaId);
  const idsDespues = c.reemplazos.map((r) => r.ofertaId);
  const cantidad = (lineaId: string) => antes.lineas.find((l) => l.id === lineaId)?.cantidad;
  const ofertasAntes = antes.lineas.map((l) => `${l.cantidad} × ${nombres([l.ofertaId])}`).join(" + ");
  const ofertasDespues = c.reemplazos.map((r) => `${cantidad(r.lineaId)} × ${nombres([r.ofertaId])}`).join(" + ");
  return [
    { etiqueta: "Proveedor", antes: nombreProveedor(e, antes.proveedorId), despues: nombreProveedor(e, c.proveedorNuevoId) },
    { etiqueta: "Oferta", antes: ofertasAntes, despues: ofertasDespues },
    { etiqueta: "Plazo", antes: contar(plazo(idsAntes), "día", "días"), despues: contar(plazo(idsDespues), "día", "días") },
    { etiqueta: "Total", antes: <Monto valor={c.totalAnterior} />, despues: <Monto valor={c.totalNuevo} className="font-bold" /> },
  ];
}

export function DiferenciaPrecio({ antes, despues }: { antes: number; despues: number }) {
  const dif = despues - antes;
  if (dif === 0) return <p className="text-sm font-semibold">El total no cambia.</p>;
  return (
    <p className={`text-sm font-semibold ${dif > 0 ? "text-ladrillo" : "text-monte"}`}>
      {dif > 0 ? "Sube " : "Baja "}
      <Monto valor={Math.abs(dif)} />: de <Monto valor={antes} /> a <Monto valor={despues} />.
    </p>
  );
}

export function TarjetaParte({
  e,
  parte,
  mostrarComision = false,
  children,
}: {
  e: Entidades;
  parte: Parte;
  mostrarComision?: boolean;
  children?: ReactNode;
}) {
  const t = totalesDe(parte.lineas);
  const zona = e.configuracion.zonaHoraria;
  const propuestas = e.propuestas.filter((p) => p.registro.entidad === "parte" && p.registro.id === parte.id);
  return (
    <Ficha>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-piedra">
            Parte {parte.id}
            {parte.version > 1 && ` · versión ${parte.version}`}
          </p>
          <h3 className="text-lg font-semibold">{nombreProveedor(e, parte.proveedorId)}</h3>
        </div>
        <ChipParte estado={parte.estado} />
      </div>
      <p className="mt-1 text-sm text-piedra">{FRASE_PARTE[parte.estado]}</p>

      <ul className="mt-3 flex flex-col gap-1 text-sm">
        {parte.lineas.map((l) => (
          <li key={l.id} className="flex flex-wrap justify-between gap-x-3">
            <span>
              {l.cantidad} × {l.nombre} <span className="text-piedra">({l.unidad})</span>
              {l.fechaServicio && <span className="block text-xs text-piedra">Fecha del servicio: {formatearFecha(l.fechaServicio)}</span>}
              <PrecioCongelado e={e} ofertaId={l.ofertaId} version={l.ofertaVersion} />
            </span>
            <span className="cifras">
              <Monto valor={l.precioUnitario} /> c/u · <Monto valor={subtotalLinea(l)} className="font-semibold" />
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-col gap-1 border-t border-monte/10 pt-2">
        <FilaMonto etiqueta="Total de la parte" valor={<Monto valor={t.bruto} className="font-semibold" />} />
        {mostrarComision && (
          <>
            <FilaMonto
              etiqueta={`Comisión del vivero (${parte.lineas.map((l) => formatearPct(l.comisionBps)).filter((v, i, a) => a.indexOf(v) === i).join(" / ")})`}
              valor={<Monto valor={t.comision} />}
            />
            <FilaMonto etiqueta="Neto para el proveedor" valor={<Monto valor={t.neto} />} />
          </>
        )}
      </div>

      {parte.estado === "Rechazada" && (
        <p className="mt-2 rounded-md bg-terracota/10 p-2 text-sm">
          <span className="font-semibold text-ladrillo">Motivo del rechazo: </span>
          {parte.motivoRechazo ?? "Sin motivo registrado."}
        </p>
      )}

      {parte.estado === "Cancelada" && (
        <p className="mt-2 rounded-md bg-arena p-2 text-sm">
          <span className="font-semibold">Motivo de la cancelación: </span>
          {parte.motivoCancelacion}
        </p>
      )}

      {propuestas.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {propuestas.map((p) => (
            <div key={p.id} className="rounded-md border border-monte/15 p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <ChipPropuesta estado={p.estado} />
                <span className="text-xs text-piedra">
                  {formatearInstante(p.creada, zona)} · propuso {nombreActor(e, p.creadorId)}
                  {p.decisorId && ` · decidió ${nombreActor(e, p.decisorId)}`}
                </span>
              </div>
              {p.estado !== "Pendiente" && (
                <p className="mt-1">
                  Reasignar a {nombreProveedor(e, (p.cambios as CambiosReasignacion).proveedorNuevoId)}: <Monto valor={(p.cambios as CambiosReasignacion).totalAnterior} /> →{" "}
                  <Monto valor={(p.cambios as CambiosReasignacion).totalNuevo} />
                  {p.motivoDecision && <span className="text-piedra"> — «{p.motivoDecision}»</span>}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {parte.historial.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-monte">Versiones anteriores ({parte.historial.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {parte.historial.map((h) => (
              <li key={h.version} className="rounded-md bg-arena p-2">
                <p className="font-semibold">
                  Versión {h.version}: {nombreProveedor(e, h.proveedorId)} · {h.estado}
                </p>
                {h.lineas.map((l) => (
                  <p key={l.id}>
                    {l.cantidad} × {l.nombre} a <Monto valor={l.precioUnitario} /> c/u
                  </p>
                ))}
                <p>
                  Total de esa versión: <Monto valor={totalesDe(h.lineas).bruto} />
                </p>
                {h.motivoRechazo && <p className="text-xs">Rechazo: «{h.motivoRechazo}»</p>}
                <p className="text-xs text-piedra">
                  Reemplazada el {formatearInstante(h.hasta, zona)}. Motivo: {h.motivo}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {children && <div className="mt-3 border-t border-monte/10 pt-3">{children}</div>}
    </Ficha>
  );
}
