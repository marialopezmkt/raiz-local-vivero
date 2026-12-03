import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { conciliarPanel } from "@/dominio/conciliacion";
import { formatearCLP, formatearFraccion } from "@/dominio/dinero";
import { metricasProveedores, resumenVentas, serieMensual, TODOS_LOS_ESTADOS, topOfertas } from "@/dominio/metricas";
import { nombrePeriodo, periodoDe, relojSistema } from "@/dominio/reloj";
import { GraficoMeses } from "@/componentes/GraficoMeses";
import { Campo, ChipParte, Ficha, Monto, Titulo, estiloCampo } from "@/componentes/ui";
import { contar, nombreProveedor } from "@/estado/consultas";
import { useDatos } from "@/estado/Tienda";
import { mesesRecientes } from "../ventas/Pedidos";

const SIN_DATOS = "Sin datos";

export function Metricas() {
  const { entidades: e } = useDatos();
  const [params, setParams] = useSearchParams();
  const periodo = params.get("mes");
  const proveedorId = params.get("proveedor");
  const zona = e.configuracion.zonaHoraria;
  const filtro = { periodo, proveedorId };

  const cambiar = (clave: string, valor: string) => {
    const p = new URLSearchParams(params);
    if (valor) p.set(clave, valor);
    else p.delete(clave);
    setParams(p, { replace: true });
  };

  const r = resumenVentas(e, filtro);
  const chequeos = conciliarPanel(e, filtro);
  const diferencias = chequeos.filter((c) => !c.coincide);
  const serie = serieMensual(e, periodo ?? periodoDe(relojSistema(), zona), 6, proveedorId);
  const top = topOfertas(e, filtro);
  const porProveedor = metricasProveedores(e).filter((m) => !proveedorId || m.proveedorId === proveedorId);
  const enlaceListado = `/ventas/pedidos?${new URLSearchParams({ ...(periodo ? { mes: periodo } : {}), ...(proveedorId ? { proveedor: proveedorId } : {}) })}`;
  // Con un solo proveedor el reparto propio/terceros no aplica (sería 0% o 100% por definición).
  const partePropia = r.ventaTotal > 0 && !proveedorId ? r.ventaPropia / r.ventaTotal : null;

  return (
    <div className="flex flex-col gap-5">
      <Titulo bajada="Venta = partes Confirmadas o posteriores de pedidos no cancelados, sin despacho. Mes = mes en que se hizo el pedido.">Métricas</Titulo>

      <div className="grid gap-3 sm:grid-cols-2">
        <Campo id="m-mes" etiqueta="Mes">
          <select id="m-mes" value={periodo ?? ""} onChange={(ev) => cambiar("mes", ev.target.value)} className={estiloCampo}>
            <option value="">Todos</option>
            {mesesRecientes(zona).map((m) => (
              <option key={m} value={m}>
                {nombrePeriodo(m)}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="m-prov" etiqueta="Proveedor">
          <select id="m-prov" value={proveedorId ?? ""} onChange={(ev) => cambiar("proveedor", ev.target.value)} className={estiloCampo}>
            <option value="">Todos</option>
            {e.proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </Campo>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador titulo="Venta total" valor={<Monto valor={r.ventaTotal} />} />
        <Indicador titulo="Comisión ganada" valor={<Monto valor={r.comision} />} />
        <Indicador
          titulo="Venta propia / de terceros"
          valor={partePropia === null ? SIN_DATOS : `${formatearFraccion(partePropia)} / ${formatearFraccion(1 - partePropia)}`}
          detalle={
            proveedorId
              ? "No aplica con un solo proveedor elegido."
              : r.ventaTotal > 0
                ? `${formatearCLP(r.ventaPropia)} propia · ${formatearCLP(r.ventaTerceros)} de terceros`
                : "No hay ventas con este filtro."
          }
        />
        <Indicador
          titulo="Ticket promedio"
          valor={r.ticketPromedio === null ? SIN_DATOS : <Monto valor={r.ticketPromedio} />}
          detalle={r.pedidosConVenta > 0 ? contar(r.pedidosConVenta, "pedido con venta", "pedidos con venta") : "No hay pedidos con venta."}
        />
      </div>

      <Ficha>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Partes por estado</h2>
          <Link to={enlaceListado} className="text-sm font-semibold text-monte underline">
            Ver estos pedidos en el listado →
          </Link>
        </div>
        <ul className="mt-2 flex flex-wrap gap-3">
          {TODOS_LOS_ESTADOS.map((s) => (
            <li key={s} className="flex items-center gap-1 text-sm">
              <ChipParte estado={s} /> <span className="cifras font-semibold">{r.partesPorEstado[s]}</span>
            </li>
          ))}
        </ul>
        <p className={`mt-3 text-sm font-semibold ${diferencias.length ? "text-ladrillo" : "text-monte"}`} role="status">
          {diferencias.length === 0
            ? "✓ Venta, comisión y partes por estado coinciden con la suma del listado de pedidos con este mismo filtro."
            : `✗ No coincide con el listado: ${diferencias.map((d) => `${d.nombre} (panel ${d.esperado}, listado ${d.obtenido})`).join("; ")}.`}
        </p>
      </Ficha>

      <Ficha>
        <h2 className="text-lg font-semibold">Venta contra comisión, últimos 6 meses</h2>
        <p className="mb-3 text-xs text-piedra">
          Hasta {nombrePeriodo(serie[serie.length - 1].periodo)}
          {proveedorId ? ` · ${nombreProveedor(e, proveedorId)}` : " · todos los proveedores"}.
        </p>
        <GraficoMeses datos={serie} />
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[18rem] text-sm">
            <caption className="sr-only">Venta y comisión por mes</caption>
            <thead>
              <tr className="border-b border-monte/20 text-left text-xs text-piedra">
                <th scope="col" className="py-1 pr-2">Mes</th>
                <th scope="col" className="py-1 pr-2 text-right">Venta</th>
                <th scope="col" className="py-1 text-right">Comisión</th>
              </tr>
            </thead>
            <tbody className="cifras">
              {serie.map((m) => (
                <tr key={m.periodo} className="border-b border-monte/10">
                  <th scope="row" className="py-1 pr-2 text-left font-normal capitalize">
                    {nombrePeriodo(m.periodo)}
                  </th>
                  <td className="py-1 pr-2 text-right">
                    <Monto valor={m.venta} />
                  </td>
                  <td className="py-1 text-right">
                    <Monto valor={m.comision} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Ficha>

      <div className="grid gap-5 lg:grid-cols-2">
        <Ficha>
          <h2 className="text-lg font-semibold">Por proveedor</h2>
          <p className="mb-2 text-xs text-piedra">Cuenta todas las respuestas, también las de partes que después se reasignaron. Sin filtro de mes.</p>
          <ul className="flex flex-col divide-y divide-monte/10">
            {porProveedor.map((m) => (
              <li key={m.proveedorId} className="py-2 text-sm">
                <p className="font-semibold">{nombreProveedor(e, m.proveedorId)}</p>
                <p>
                  Tasa de rechazo: <strong>{m.tasaRechazo === null ? SIN_DATOS : formatearFraccion(m.tasaRechazo)}</strong>
                  {m.tasaRechazo !== null && <span className="text-piedra"> ({m.rechazos} de {contar(m.respuestas, "respuesta", "respuestas")})</span>}
                </p>
                <p>
                  Horas promedio de confirmación:{" "}
                  <strong>{m.horasConfirmacion === null ? SIN_DATOS : `${m.horasConfirmacion.toLocaleString("es-CL")} h`}</strong>
                  {m.horasConfirmacion !== null && <span className="text-piedra"> ({contar(m.confirmaciones, "confirmación", "confirmaciones")})</span>}
                </p>
              </li>
            ))}
          </ul>
        </Ficha>
        <Ficha>
          <h2 className="text-lg font-semibold">Top 5 ofertas</h2>
          <p className="mb-2 text-xs text-piedra">Por monto vendido, con el filtro elegido.</p>
          {top.length === 0 ? (
            <p className="text-sm text-piedra">{SIN_DATOS}: no hay ventas con este filtro.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {top.map((o, i) => (
                <li key={o.ofertaId} className="flex items-baseline justify-between gap-3 text-sm">
                  <span>
                    {i + 1}. {o.nombre} <span className="text-piedra">({o.cantidad} u.)</span>
                  </span>
                  <Monto valor={o.monto} className="font-semibold" />
                </li>
              ))}
            </ol>
          )}
        </Ficha>
      </div>
    </div>
  );
}

function Indicador({ titulo, valor, detalle }: { titulo: string; valor: ReactNode; detalle?: string }) {
  return (
    <Ficha>
      <p className="text-sm text-piedra">{titulo}</p>
      <p className="mt-1 font-titulo text-2xl text-monte">{valor}</p>
      {detalle && <p className="mt-1 text-xs text-piedra">{detalle}</p>}
    </Ficha>
  );
}
