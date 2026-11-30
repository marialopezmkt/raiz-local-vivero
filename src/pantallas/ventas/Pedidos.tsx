import { Link, useSearchParams } from "react-router-dom";
import { filasPedidos, TODOS_LOS_ESTADOS } from "@/dominio/metricas";
import { estadoPedido, partesDePedido, totalPedido } from "@/dominio/reglas";
import { formatearInstante, nombrePeriodo, periodoDe, relojSistema, sumarMeses } from "@/dominio/reloj";
import type { EstadoParte, EstadoPedido } from "@/dominio/tipos";
import { Campo, ChipAviso, ChipPago, ChipParte, ChipPedido, Ficha, FilaMonto, Monto, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { nombreCliente, nombreProveedor } from "@/estado/consultas";
import { useDatos } from "@/estado/Tienda";

type FiltroPago = "todos" | "pagados" | "sin-pagar";

/** Meses que se pueden elegir en filtros (el actual y los 11 anteriores). */
export function mesesRecientes(zona: string): string[] {
  const actual = periodoDe(relojSistema(), zona);
  return Array.from({ length: 12 }, (_, i) => sumarMeses(actual, -i));
}

export function Pedidos() {
  const { entidades: e } = useDatos();
  const [params, setParams] = useSearchParams();
  const estado = (params.get("estado") ?? "todos") as EstadoPedido | "todos";
  const pago = (params.get("pago") ?? "todos") as FiltroPago;
  const soloRechazadas = params.get("rechazadas") === "1";
  const periodo = params.get("mes");
  const proveedorId = params.get("proveedor");
  const zona = e.configuracion.zonaHoraria;

  const cambiar = (clave: string, valor: string | null) => {
    const p = new URLSearchParams(params);
    if (valor === null || valor === "todos" || valor === "") p.delete(clave);
    else p.set(clave, valor);
    setParams(p, { replace: true });
  };

  // Mes y proveedor: el mismo filtro que usa el panel de métricas.
  const filtro = { periodo, proveedorId };
  const filas = e.pedidos
    .filter((p) => !periodo || periodoDe(p.creado, zona) === periodo)
    .map((p) => {
      const todas = partesDePedido(e, p.id);
      const partes = proveedorId ? todas.filter((x) => x.proveedorId === proveedorId) : todas;
      return { pedido: p, todas, partes, estado: estadoPedido(p, todas), total: totalPedido(p, todas).total };
    })
    .filter((f) => f.partes.length > 0)
    .filter((f) => estado === "todos" || f.estado === estado)
    .filter((f) => pago === "todos" || (pago === "pagados" ? f.pedido.pago !== null : f.pedido.pago === null))
    .filter((f) => !soloRechazadas || f.partes.some((p) => p.estado === "Rechazada"))
    .sort((a, b) => b.pedido.numero - a.pedido.numero);

  // Resumen de lo listado: misma definición que el panel (sin cancelados; venta = partes confirmadas o posteriores).
  const visibles = new Set(filas.map((f) => f.pedido.id));
  const resumen = filasPedidos(e, filtro).filter((f) => visibles.has(f.pedido.id));
  const venta = resumen.reduce((s, f) => s + f.venta, 0);
  const comision = resumen.reduce((s, f) => s + f.comision, 0);
  const porEstado = Object.fromEntries(TODOS_LOS_ESTADOS.map((s) => [s, resumen.reduce((t, f) => t + f.partesPorEstado[s], 0)])) as Record<EstadoParte, number>;
  const otrosFiltros = estado !== "todos" || pago !== "todos" || soloRechazadas;
  const cancelados = filas.filter((f) => f.pedido.cancelacion).length;

  return (
    <div>
      <Titulo bajada="Marcá pagos y entregas, y reasigná las partes que un proveedor rechazó.">Pedidos</Titulo>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Campo id="f-mes" etiqueta="Mes del pedido">
          <select id="f-mes" value={periodo ?? ""} onChange={(ev) => cambiar("mes", ev.target.value)} className={estiloCampo}>
            <option value="">Todos</option>
            {mesesRecientes(zona).map((m) => (
              <option key={m} value={m}>
                {nombrePeriodo(m)}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="f-prov" etiqueta="Proveedor">
          <select id="f-prov" value={proveedorId ?? ""} onChange={(ev) => cambiar("proveedor", ev.target.value)} className={estiloCampo}>
            <option value="">Todos</option>
            {e.proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="f-estado" etiqueta="Estado del pedido">
          <select id="f-estado" value={estado} onChange={(ev) => cambiar("estado", ev.target.value)} className={estiloCampo}>
            <option value="todos">Todos</option>
            {(["Enviado", "En curso", "Completo", "Cancelado"] as EstadoPedido[]).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Campo>
        <Campo id="f-pago" etiqueta="Pago">
          <select id="f-pago" value={pago} onChange={(ev) => cambiar("pago", ev.target.value)} className={estiloCampo}>
            <option value="todos">Todos</option>
            <option value="pagados">Pagados</option>
            <option value="sin-pagar">Sin pagar</option>
          </select>
        </Campo>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm font-semibold">
          <input type="checkbox" checked={soloRechazadas} onChange={(ev) => cambiar("rechazadas", ev.target.checked ? "1" : null)} className="size-5 accent-salvia" />
          Solo con partes rechazadas
        </label>
      </div>

      <Ficha className="mb-4">
        <h2 className="text-lg font-semibold">Resumen de lo listado</h2>
        <p className="mb-2 text-xs text-piedra">
          {filas.length} {filas.length === 1 ? "pedido" : "pedidos"}
          {cancelados > 0 && ` (${cancelados} cancelado${cancelados > 1 ? "s" : ""}, que no suman)`}
          {proveedorId && ` · solo las partes de ${nombreProveedor(e, proveedorId)}`}. Venta = partes Confirmadas o posteriores, sin despacho.
        </p>
        <div className="grid gap-x-8 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <FilaMonto etiqueta="Venta total" valor={<Monto valor={venta} />} />
            <FilaMonto etiqueta="Comisión ganada" valor={<Monto valor={comision} />} />
          </div>
          <ul className="mt-2 flex flex-wrap gap-2 sm:mt-0" aria-label="Partes por estado">
            {TODOS_LOS_ESTADOS.map((s) => (
              <li key={s} className="flex items-center gap-1 text-sm">
                <ChipParte estado={s} /> <span className="cifras font-semibold">{porEstado[s]}</span>
              </li>
            ))}
          </ul>
        </div>
        {otrosFiltros && <p className="mt-2 text-xs text-ladrillo">Para comparar con el panel de métricas, dejá Estado, Pago y «Solo con partes rechazadas» sin filtrar.</p>}
      </Ficha>

      {filas.length === 0 ? (
        <Vacio titulo="No hay pedidos con estos filtros." />
      ) : (
        <ul className="flex flex-col gap-2">
          {filas.map(({ pedido, partes, estado: est, total }) => {
            const rechazadas = partes.filter((p) => p.estado === "Rechazada").length;
            return (
              <li key={pedido.id}>
                <Link to={`/ventas/pedidos/${pedido.id}`} className="block rounded-xl border border-monte/15 bg-white p-3 hover:border-salvia sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-monte">
                      N.º {pedido.numero} · {nombreCliente(e, pedido.clienteId)}
                    </span>
                    <span className="font-semibold">
                      <Monto valor={total} />
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-piedra">
                    <ChipPedido estado={est} />
                    <ChipPago pagado={pedido.pago !== null} />
                    {rechazadas > 0 && <ChipAviso texto={`${rechazadas} rechazada${rechazadas > 1 ? "s" : ""}`} />}
                    <span>{formatearInstante(pedido.creado, zona)}</span>
                    <span>
                      · {partes.length} {partes.length === 1 ? "parte" : "partes"}
                      {proveedorId ? ` de ${nombreProveedor(e, proveedorId)}` : ""}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
