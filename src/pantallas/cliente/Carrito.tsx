import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { COMUNAS_REGION, NOMBRE_REGION, SEDES } from "@/dominio/catalogo";
import { costoDespacho, explicarDespacho, faltante, fechaMinimaServicio, precioVigente, problemaFechaServicio, problemaLugarServicio } from "@/dominio/reglas";
import { relojSistema } from "@/dominio/reloj";
import type { Entrega, RegionDespacho } from "@/dominio/tipos";
import { AvisoError, Boton, Campo, EnlaceBoton, Ficha, FilaMonto, Monto, Titulo, Vacio, estiloCampo } from "@/componentes/ui";
import { disponibilidad, nombreProveedor } from "@/estado/consultas";
import { useDatos, useOperacion, useTienda } from "@/estado/Tienda";

type Modo = "retiro" | "despacho";

export function Carrito() {
  const { entidades } = useDatos();
  const { carrito: borrador, setCarrito, actor } = useTienda();
  // Una oferta agregada en la demo puede dejar de existir si se restauran los datos en otra pestaña.
  const carrito = borrador.filter((l) => entidades.ofertas.some((o) => o.id === l.ofertaId));
  const { hacer, error, reintentar, puedeReintentar } = useOperacion();
  const navegar = useNavigate();
  const ahora = relojSistema();
  const config = entidades.configuracion;
  const minima = fechaMinimaServicio(ahora, config);

  const [modo, setModo] = useState<Modo>("retiro");
  const [sedeId, setSedeId] = useState(SEDES[0].id);
  const [region, setRegion] = useState<RegionDespacho>("ohiggins");
  const [comuna, setComuna] = useState(COMUNAS_REGION[0]);
  const [direccion, setDireccion] = useState("");

  if (carrito.length === 0) {
    return (
      <div>
        <Titulo>Carrito</Titulo>
        <Vacio titulo="Tu carrito está vacío.">
          <p className="mb-3">Elegí plantas, insumos o servicios en el catálogo.</p>
          <EnlaceBoton to="/catalogo" variante="principal">
            Ir al catálogo
          </EnlaceBoton>
        </Vacio>
      </div>
    );
  }

  const lineas = carrito.map((l) => {
    const oferta = entidades.ofertas.find((o) => o.id === l.ofertaId)!;
    const fecha = oferta.tipo === "servicio" ? (l.fechaServicio ?? minima) : null;
    return { ...l, oferta, fechaServicio: fecha, precio: precioVigente(oferta).precio };
  });
  const entrega: Entrega =
    modo === "retiro" ? { modo, sedeId } : { modo, region, comuna: comuna.trim(), direccion: direccion.trim() };
  const subtotal = lineas.reduce((s, l) => s + l.cantidad * l.precio, 0);
  const despacho = costoDespacho(entrega, subtotal, config);
  const porProveedor = new Map<string, typeof lineas>();
  for (const l of lineas) porProveedor.set(l.oferta.proveedorId, [...(porProveedor.get(l.oferta.proveedorId) ?? []), l]);

  // Mismas reglas que el motor, para avisar antes de confirmar.
  const problemas: string[] = lineas.filter((l) => l.oferta.pausada).map((l) => `${l.oferta.nombre}: el proveedor pausó esta oferta. Quitala para confirmar el pedido.`);
  const falta = faltante(entidades, lineas.map((l) => ({ ofertaId: l.ofertaId, cantidad: l.cantidad, fechaServicio: l.fechaServicio })));
  if (falta) problemas.push(falta.mensaje);
  for (const l of lineas.filter((x) => x.fechaServicio)) {
    const p = problemaFechaServicio(l.fechaServicio!, ahora, config);
    if (p) problemas.push(`${l.oferta.nombre}: ${p}`);
  }
  if (lineas.some((l) => l.fechaServicio)) {
    const lugar = problemaLugarServicio(entrega);
    if (lugar) problemas.push(lugar);
  }
  if (entrega.modo === "despacho" && (!entrega.comuna || !entrega.direccion)) problemas.push("Completá la comuna y la dirección de despacho.");

  const cambiar = (ofertaId: string, cambios: { cantidad?: number; fechaServicio?: string }) =>
    setCarrito((previo) => previo.map((l) => (l.ofertaId === ofertaId ? { ...l, ...cambios } : l)));
  const quitar = (ofertaId: string) => setCarrito((previo) => previo.filter((l) => l.ofertaId !== ofertaId));

  const confirmar = () => {
    if (!actor?.clienteId) return;
    const r = hacer(
      "crearPedido",
      { entidad: "pedido", id: "nuevo" },
      { clienteId: actor.clienteId, lineas: lineas.map((l) => ({ ofertaId: l.ofertaId, cantidad: l.cantidad, fechaServicio: l.fechaServicio })), entrega },
      null,
      "Pedido enviado.",
    );
    alTerminar(r);
  };
  const alTerminar = (r: ReturnType<typeof hacer>) => {
    if (r?.ok) {
      setCarrito([]);
      navegar(`/mis-pedidos/${r.creados[0]}`, { state: { aviso: "Tu pedido se envió. Cada proveedor va a confirmar su parte." } });
    }
  };

  return (
    <div>
      <Titulo bajada="Revisá cantidades y fechas. Al confirmar, cada proveedor recibe su parte.">Carrito</Titulo>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-5">
          <Ficha>
            <h2 className="mb-3 text-lg font-semibold">Lo que llevás</h2>
            <ul className="flex flex-col divide-y divide-monte/10">
              {lineas.map((l) => {
                const disp = disponibilidad(entidades, l.oferta, ahora, l.fechaServicio ?? undefined);
                return (
                  <li key={l.ofertaId} className="flex flex-col gap-2 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{l.oferta.nombre}</p>
                      <p className="text-sm text-piedra">
                        <Monto valor={l.precio} /> por {l.oferta.unidad} · {nombreProveedor(entidades, l.oferta.proveedorId)}
                      </p>
                      <p className={`text-xs font-semibold ${disp.agotada ? "text-ladrillo" : "text-piedra"}`}>{disp.texto}</p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-20">
                        <label htmlFor={`c-${l.ofertaId}`} className="text-xs font-semibold">
                          Cantidad
                        </label>
                        <input
                          id={`c-${l.ofertaId}`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={l.cantidad}
                          onChange={(ev) => cambiar(l.ofertaId, { cantidad: Math.max(1, Math.floor(Number(ev.target.value) || 1)) })}
                          className={estiloCampo}
                        />
                      </div>
                      {l.fechaServicio && (
                        <div>
                          <label htmlFor={`f-${l.ofertaId}`} className="text-xs font-semibold">
                            Fecha del servicio
                          </label>
                          <input
                            id={`f-${l.ofertaId}`}
                            type="date"
                            value={l.fechaServicio}
                            onChange={(ev) => cambiar(l.ofertaId, { fechaServicio: ev.target.value })}
                            className={estiloCampo}
                          />
                        </div>
                      )}
                      <p className="cifras ml-auto min-w-24 self-center text-right font-semibold">
                        <Monto valor={l.cantidad * l.precio} />
                      </p>
                      <Boton variante="texto" onClick={() => quitar(l.ofertaId)} aria-label={`Quitar ${l.oferta.nombre}`}>
                        Quitar
                      </Boton>
                    </div>
                  </li>
                );
              })}
            </ul>
            {lineas.some((l) => l.fechaServicio) && (
              <p className="mt-2 text-xs text-piedra">
                Los servicios se piden con {config.anticipacionServicioDias} días de anticipación: la primera fecha posible es el {minima.split("-").reverse().join("/")}.
              </p>
            )}
          </Ficha>

          <Ficha>
            <h2 className="mb-3 text-lg font-semibold">Retiro o despacho</h2>
            <fieldset className="flex flex-col gap-3">
              <legend className="sr-only">Forma de entrega</legend>
              <div className="flex flex-wrap gap-4">
                {(["retiro", "despacho"] as Modo[]).map((m) => (
                  <label key={m} className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input type="radio" name="modo" value={m} checked={modo === m} onChange={() => setModo(m)} className="size-5 accent-salvia" />
                    {m === "retiro" ? "Retiro en sede (gratis)" : "Despacho"}
                  </label>
                ))}
              </div>
              {modo === "retiro" ? (
                <Campo id="sede" etiqueta="Sede">
                  <select id="sede" value={sedeId} onChange={(ev) => setSedeId(ev.target.value)} className={estiloCampo}>
                    {SEDES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre} — {s.direccion}
                      </option>
                    ))}
                  </select>
                </Campo>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo id="region" etiqueta="Región">
                    <select
                      id="region"
                      value={region}
                      onChange={(ev) => {
                        const r = ev.target.value as RegionDespacho;
                        setRegion(r);
                        setComuna(r === "ohiggins" ? COMUNAS_REGION[0] : "");
                      }}
                      className={estiloCampo}
                    >
                      {(Object.keys(NOMBRE_REGION) as RegionDespacho[]).map((r) => (
                        <option key={r} value={r}>
                          {NOMBRE_REGION[r]}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo id="comuna" etiqueta="Comuna">
                    {region === "ohiggins" ? (
                      <select id="comuna" value={comuna} onChange={(ev) => setComuna(ev.target.value)} className={estiloCampo}>
                        {COMUNAS_REGION.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    ) : (
                      <input id="comuna" value={comuna} onChange={(ev) => setComuna(ev.target.value)} className={estiloCampo} autoComplete="address-level2" />
                    )}
                  </Campo>
                  <div className="sm:col-span-2">
                    <Campo id="direccion" etiqueta="Dirección">
                      <input id="direccion" value={direccion} onChange={(ev) => setDireccion(ev.target.value)} className={estiloCampo} autoComplete="street-address" />
                    </Campo>
                  </div>
                </div>
              )}
              <p className="text-sm text-piedra">{explicarDespacho(entrega, subtotal, config)}</p>
            </fieldset>
          </Ficha>
        </div>

        <aside className="flex flex-col gap-4">
          <Ficha>
            <h2 className="mb-1 text-lg font-semibold">Así se reparte tu pedido</h2>
            <p className="mb-3 text-xs text-piedra">Una parte por proveedor. Cada uno confirma la suya.</p>
            <ul className="mb-3 flex flex-col gap-2">
              {[...porProveedor.entries()].map(([proveedorId, ls], i) => (
                <li key={proveedorId}>
                  <FilaMonto etiqueta={`Parte ${i + 1}: ${nombreProveedor(entidades, proveedorId)}`} valor={<Monto valor={ls.reduce((s, l) => s + l.cantidad * l.precio, 0)} />} />
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-1">
              <FilaMonto etiqueta="Suma de las partes" valor={<Monto valor={subtotal} />} />
              <FilaMonto etiqueta="Despacho" valor={despacho === 0 ? "Gratis" : <Monto valor={despacho} />} />
              <FilaMonto etiqueta="Total" valor={<Monto valor={subtotal + despacho} />} fuerte />
            </div>
          </Ficha>

          {problemas.length > 0 && (
            <div role="alert" className="rounded-lg border border-terracota bg-terracota/10 p-3 text-sm">
              <p className="font-semibold text-ladrillo">Antes de confirmar:</p>
              <ul className="mt-1 list-disc pl-5">
                {problemas.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {error && <AvisoError mensaje={error} onReintentar={puedeReintentar ? () => alTerminar(reintentar()) : undefined} />}
          <Boton onClick={confirmar} disabled={problemas.length > 0}>
            Confirmar pedido
          </Boton>
        </aside>
      </div>
    </div>
  );
}
