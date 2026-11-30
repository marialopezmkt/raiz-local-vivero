import { Route, Routes } from "react-router-dom";
import { Layout, SoloPara } from "@/componentes/Layout";
import { useTienda } from "@/estado/Tienda";
import { DatosDanados } from "@/pantallas/DatosDanados";
import { Inicio } from "@/pantallas/Inicio";
import { Carrito } from "@/pantallas/cliente/Carrito";
import { Catalogo } from "@/pantallas/cliente/Catalogo";
import { MisPedidos } from "@/pantallas/cliente/MisPedidos";
import { PedidoCliente } from "@/pantallas/cliente/PedidoCliente";
import { MisPartes } from "@/pantallas/proveedor/MisPartes";
import { Pedidos } from "@/pantallas/ventas/Pedidos";
import { PedidoVentas } from "@/pantallas/ventas/PedidoVentas";
import { Liquidaciones } from "@/pantallas/admin/Liquidaciones";
import { LiquidacionDetalle } from "@/pantallas/admin/LiquidacionDetalle";
import { Vacio, EnlaceBoton } from "@/componentes/ui";
import { MisOfertas } from "@/pantallas/proveedor/MisOfertas";
import { Metricas } from "@/pantallas/admin/Metricas";
import { Proveedores } from "@/pantallas/admin/Proveedores";
import { Comisiones } from "@/pantallas/admin/Comisiones";
import { Historial } from "@/pantallas/admin/Historial";
import { Respaldo } from "@/pantallas/admin/Respaldo";

export default function App() {
  const { estado } = useTienda();
  if (!estado) return <DatosDanados />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Inicio />} />
        <Route path="/catalogo" element={<SoloPara roles={["cliente"]}><Catalogo /></SoloPara>} />
        <Route path="/carrito" element={<SoloPara roles={["cliente"]}><Carrito /></SoloPara>} />
        <Route path="/mis-pedidos" element={<SoloPara roles={["cliente"]}><MisPedidos /></SoloPara>} />
        <Route path="/mis-pedidos/:id" element={<SoloPara roles={["cliente"]}><PedidoCliente /></SoloPara>} />
        <Route path="/proveedor/partes" element={<SoloPara roles={["proveedor", "admin"]}><MisPartes /></SoloPara>} />
        <Route path="/ventas/pedidos" element={<SoloPara roles={["ventas", "admin"]}><Pedidos /></SoloPara>} />
        <Route path="/ventas/pedidos/:id" element={<SoloPara roles={["ventas", "admin"]}><PedidoVentas /></SoloPara>} />
        <Route path="/proveedor/ofertas" element={<SoloPara roles={["proveedor", "admin"]}><MisOfertas /></SoloPara>} />
        <Route path="/admin/liquidaciones" element={<SoloPara roles={["admin"]}><Liquidaciones /></SoloPara>} />
        <Route path="/admin/liquidaciones/:id" element={<SoloPara roles={["admin"]}><LiquidacionDetalle /></SoloPara>} />
        <Route path="/admin/metricas" element={<SoloPara roles={["admin"]}><Metricas /></SoloPara>} />
        <Route path="/admin/proveedores" element={<SoloPara roles={["admin"]}><Proveedores /></SoloPara>} />
        <Route path="/admin/comisiones" element={<SoloPara roles={["admin"]}><Comisiones /></SoloPara>} />
        <Route path="/admin/historial" element={<SoloPara roles={["admin"]}><Historial /></SoloPara>} />
        <Route path="/admin/respaldo" element={<SoloPara roles={["admin"]}><Respaldo /></SoloPara>} />
        <Route
          path="*"
          element={
            <Vacio titulo="Esta página no existe.">
              <EnlaceBoton to="/">Ir al inicio</EnlaceBoton>
            </Vacio>
          }
        />
      </Route>
    </Routes>
  );
}
