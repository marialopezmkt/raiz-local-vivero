import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { netoConAjustes, partesExcluidas, partesLiquidables, sumarLineas, ajustesDe } from "@/dominio/liquidacion";
import { nombrePeriodo, periodoDe, relojSistema, sumarMeses } from "@/dominio/reloj";
import { AvisoError, Boton, Campo, Ficha, FilaMonto, Monto, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { nombreProveedor } from "@/estado/consultas";
import { useDatos, useOperacion } from "@/estado/Tienda";

export function Liquidaciones() {
  const { entidades: e } = useDatos();
  const liquidaciones = [...e.liquidaciones].sort((a, b) => b.numero - a.numero);
  return (
    <div className="flex flex-col gap-6">
      <Titulo bajada="Suma las partes Entregadas o Realizadas de pedidos pagados del mes, resta la comisión y muestra el neto. Lo propio del vivero no se liquida.">
        Liquidaciones
      </Titulo>
      <NuevaLiquidacion />
      <section>
        <h2 className="mb-3 text-xl font-semibold">Liquidaciones cerradas</h2>
        {liquidaciones.length === 0 ? (
          <Vacio titulo="Todavía no hay liquidaciones cerradas." />
        ) : (
          <ul className="flex flex-col gap-2">
            {liquidaciones.map((l) => {
              const ajustes = ajustesDe(e, l.id);
              const pendientes = e.propuestas.filter((p) => p.registro.id === l.id && p.estado === "Pendiente").length;
              return (
                <li key={l.id}>
                  <Link to={`/admin/liquidaciones/${l.id}`} className="block rounded-xl border border-monte/15 bg-white p-3 hover:border-salvia sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-monte">
                        N.º {l.numero} · {nombreProveedor(e, l.proveedorId)}
                      </span>
                      <span className="font-semibold">
                        Neto <Monto valor={netoConAjustes(e, l)} />
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-piedra">
                      {nombrePeriodo(l.periodo)} · {l.lineas.length} {l.lineas.length === 1 ? "parte" : "partes"}
                      {ajustes.length > 0 && ` · ${ajustes.length} ajuste${ajustes.length > 1 ? "s" : ""}`}
                      {pendientes > 0 && ` · ${pendientes} ajuste pendiente de aprobación`}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function NuevaLiquidacion() {
  const { entidades: e } = useDatos();
  const op = useOperacion();
  const navegar = useNavigate();
  const terceros = e.proveedores.filter((p) => !p.esPropio);
  const mesActual = periodoDe(relojSistema(), e.configuracion.zonaHoraria);
  const meses = Array.from({ length: 7 }, (_, i) => sumarMeses(mesActual, -i));
  const [proveedorId, setProveedorId] = useState(terceros[0].id);
  const [periodo, setPeriodo] = useState(sumarMeses(mesActual, -1));
  const [confirmando, setConfirmando] = useState(false);

  const lineas = partesLiquidables(e, proveedorId, periodo);
  const excluidas = partesExcluidas(e, proveedorId, periodo);
  const totales = sumarLineas(lineas);
  const numeroPedido = (id: string) => e.pedidos.find((p) => p.id === id)?.numero;

  const confirmar = () => {
    const r = op.hacer(
      "confirmarLiquidacion",
      { entidad: "proveedor", id: proveedorId },
      { periodo, partes: lineas.map((l) => l.parteId) },
      null,
      "Liquidación confirmada.",
    );
    if (r?.ok) navegar(`/admin/liquidaciones/${r.creados[0]}`, { state: { aviso: "Liquidación confirmada. Sus partes quedaron Liquidadas y no se editan." } });
    else setConfirmando(false);
  };

  return (
    <Ficha>
      <h2 className="mb-3 text-xl font-semibold">Nueva liquidación</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo id="liq-prov" etiqueta="Proveedor" ayuda="El Vivero propio no aparece: lo propio no genera liquidación.">
          <select
            id="liq-prov"
            value={proveedorId}
            onChange={(ev) => {
              setProveedorId(ev.target.value);
              setConfirmando(false);
            }}
            className={estiloCampo}
          >
            {terceros.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="liq-mes" etiqueta="Mes">
          <select
            id="liq-mes"
            value={periodo}
            onChange={(ev) => {
              setPeriodo(ev.target.value);
              setConfirmando(false);
            }}
            className={estiloCampo}
          >
            {meses.map((m) => (
              <option key={m} value={m}>
                {nombrePeriodo(m)}
              </option>
            ))}
          </select>
        </Campo>
      </div>

      <div className="mt-4">
        {lineas.length === 0 ? (
          <Vacio titulo={`${nombreProveedor(e, proveedorId)} no tiene partes para liquidar en ${nombrePeriodo(periodo)}.`}>
            Entran solo las partes Entregadas o Realizadas en ese mes, de pedidos pagados y todavía sin liquidar.
          </Vacio>
        ) : (
          <>
            <TablaLineas lineas={lineas} numeroPedido={numeroPedido} />
            <div className="mt-3 flex max-w-sm flex-col gap-1 sm:ml-auto">
              <FilaMonto etiqueta={`Bruto (${lineas.length} ${lineas.length === 1 ? "parte" : "partes"})`} valor={<Monto valor={totales.bruto} />} />
              <FilaMonto etiqueta="Comisión del vivero" valor={<>−<Monto valor={totales.comision} /></>} />
              <FilaMonto etiqueta="Neto a pagar" valor={<Monto valor={totales.neto} />} fuerte />
            </div>
          </>
        )}
        {excluidas.length > 0 && (
          <div className="mt-3 rounded-lg bg-arena p-3 text-sm">
            <p className="font-semibold">No entran ({excluidas.length}):</p>
            <ul className="mt-1 list-disc pl-5">
              {excluidas.map((x) => (
                <li key={x.parteId}>
                  Parte {x.parteId}: {x.motivo}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {op.error && (
        <div className="mt-3">
          <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? op.reintentar : undefined} />
        </div>
      )}
      {lineas.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!confirmando ? (
            <Boton onClick={() => setConfirmando(true)}>Confirmar liquidación</Boton>
          ) : (
            <>
              <p className="w-full text-sm">
                Al confirmar, {lineas.length === 1 ? "esta parte pasa a Liquidada y ya no se edita" : `estas ${lineas.length} partes pasan a Liquidada y ya no se editan`}. ¿Seguimos?
              </p>
              <Boton onClick={confirmar}>Sí, confirmar</Boton>
              <Boton variante="secundario" onClick={() => setConfirmando(false)}>
                Volver
              </Boton>
            </>
          )}
        </div>
      )}
    </Ficha>
  );
}

export function TablaLineas({ lineas, numeroPedido }: { lineas: { parteId: string; pedidoId: string; bruto: number; comision: number; neto: number }[]; numeroPedido: (id: string) => number | undefined }) {
  return (
    <>
      {/* Celular: una ficha por parte, sin desplazamiento lateral. */}
      <ul className="flex flex-col gap-2 sm:hidden">
        {lineas.map((l) => (
          <li key={l.parteId} className="rounded-lg border border-monte/15 p-3 text-sm">
            <p className="mb-1 font-semibold">
              <Link to={`/ventas/pedidos/${l.pedidoId}`} className="text-monte underline">
                Pedido N.º {numeroPedido(l.pedidoId)}
              </Link>{" "}
              <span className="font-normal text-piedra">· parte {l.parteId}</span>
            </p>
            <FilaMonto etiqueta="Bruto" valor={<Monto valor={l.bruto} />} />
            <FilaMonto etiqueta="Comisión" valor={<Monto valor={l.comision} />} />
            <FilaMonto etiqueta="Neto" valor={<Monto valor={l.neto} className="font-semibold" />} />
          </li>
        ))}
      </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[20rem] text-sm">
        <thead>
          <tr className="border-b border-monte/20 text-left text-xs text-piedra">
            <th scope="col" className="py-2 pr-2">Pedido</th>
            <th scope="col" className="py-2 pr-2">Parte</th>
            <th scope="col" className="py-2 pr-2 text-right">Bruto</th>
            <th scope="col" className="py-2 pr-2 text-right">Comisión</th>
            <th scope="col" className="py-2 text-right">Neto</th>
          </tr>
        </thead>
        <tbody className="cifras">
          {lineas.map((l) => (
            <tr key={l.parteId} className="border-b border-monte/10">
              <td className="py-2 pr-2">
                <Link to={`/ventas/pedidos/${l.pedidoId}`} className="text-monte underline">
                  N.º {numeroPedido(l.pedidoId)}
                </Link>
              </td>
              <td className="py-2 pr-2">{l.parteId}</td>
              <td className="py-2 pr-2 text-right">
                <Monto valor={l.bruto} />
              </td>
              <td className="py-2 pr-2 text-right">
                <Monto valor={l.comision} />
              </td>
              <td className="py-2 text-right">
                <Monto valor={l.neto} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}
