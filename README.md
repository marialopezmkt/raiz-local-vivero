# Raíz Local — pedidos con proveedores asociados y comisiones

Marketplace interno de un vivero de la costa de O'Higgins que también hace paisajismo. La
clienta arma **un solo pedido** con plantas del vivero, de productores asociados y trabajos de
instaladores externos; la app lo reparte en **una parte por proveedor**, cada proveedor
confirma la suya, Ventas marca pagos y entregas, y Administración **liquida** a cada proveedor
con la comisión ya descontada y mira las métricas.

**App publicada:** https://marialopezmkt.github.io/raiz-local-vivero/

**Repositorio:** https://github.com/marialopezmkt/raiz-local-vivero

**Especificación del dominio:** [`ESPECIFICACION-DOMINIO.md`](ESPECIFICACION-DOMINIO.md) reúne
entidades, relaciones, estados, unidades, reglas de cálculo, por qué una operación se acepta o falla
y «proveedor y comisión congelados».

**En este README:**
[Arrancarlo](#cómo-arrancarlo-en-tu-computadora) ·
[Acceso y clave](#acceso-roles-y-clave-del-panel) ·
[Cómo se reparte, se cobra y se liquida](#cómo-se-reparte-se-cobra-y-se-liquida-un-pedido) ·
[Datos sintéticos](#cómo-se-preparan-los-datos-sintéticos) ·
[RUT](#validación-del-rut) ·
[Recorrido de demostración](#recorrido-de-demostración-por-etapas) ·
[Conciliación de un caso](#conciliación-manual-de-un-caso-completo) ·
[Criterios de aceptación](#cómo-comprobar-los-criterios-de-aceptación) ·
[Decisiones](#decisiones-tomadas-donde-el-encargo-no-lo-dice-o-se-contradice) ·
[Limitaciones](#limitaciones-de-la-demo) ·
[Pruebas y resultados](#pruebas-y-resultados-observados)

> **Si ya habías abierto una versión anterior en este navegador**, la app conserva esos datos. Para ver los
> 18 clientes y todos los estados, entrá como Ana Reyes → Ajustes → **«Restaurar datos de prueba»**.

## Cómo arrancarlo en tu computadora

Hace falta [Node.js](https://nodejs.org/) 20 o superior.

```bash
npm install
npm run dev
```

Abre la app en `http://localhost:5173/raiz-local-vivero/`.

Para verla como queda publicada (con la ruta `/raiz-local-vivero/` de GitHub Pages):

```bash
npm run build
npm run preview
```

Para validar en limpio (borra el caché de TypeScript, compila y corre las pruebas):

```bash
npm run verificar
```

## Acceso, roles y «clave del panel»

**No hay contraseña ni login: es acceso local sin verificación de identidad.** Así lo pide el
encargo: el rol se elige con un selector en el inicio y cualquiera que use este navegador puede
entrar con cualquier rol. La pantalla de inicio y el pie de página lo dicen.

| Rol | Personas de prueba | Qué hace |
|---|---|---|
| Cliente | Carla Fuentes, Diego Morales, Paula Soto, Tomás Herrera, Inés Vergara y 13 más | Catálogo, carrito, sus pedidos, cancelar partes no confirmadas, compartir el resumen, aceptar o rechazar reasignaciones |
| Proveedor | uno por cada proveedor de ejemplo | Confirmar o rechazar sus partes, marcarlas Listas o Realizadas, agregar y pausar ofertas, mantener precios, stock y cupos |
| Ventas | Beto Díaz | Pedidos, pagos, entregas, reasignar partes rechazadas |
| Administración | Ana Reyes y Rocío Vidal | Todo lo anterior, más métricas, liquidaciones y sus correcciones, proveedores, comisiones, historial y ajustes de la app |

Hay dos personas de Administración porque **quien propone un ajuste no puede autorizarlo**.

**La única «clave» de la app es la de localStorage:** todo se guarda en la clave
`raiz-local-vivero`. Para cambiarla, editá la constante `CLAVE_APP` en
[`src/dominio/persistencia.ts`](src/dominio/persistencia.ts) y volvé a compilar: la app arranca
con datos de prueba nuevos en la clave nueva, sin borrar los de la anterior.

**Por qué no verifica la identidad:** no hay servidor que pueda comprobar quién entra. Una contraseña
guardada en el navegador se podría leer o saltear, y daría una seguridad que no existe. El selector sirve
para recorrer la demo desde cada rol. Las reglas igual se controlan en el motor: un proveedor no puede
confirmar la parte de otro aunque se arme la operación a mano.

## Cómo se reparte, se cobra y se liquida un pedido

- **Cómo se divide en partes.** Al confirmar, la app agrupa las líneas del carrito por el proveedor de cada
  oferta y crea **una parte por proveedor**. 10 lavandas (vivero), 6 quillayes (productor de nativas) y una
  instalación de riego (técnico) son 3 partes. Cada proveedor confirma o rechaza la suya sin afectar a las
  demás. El total es la suma de las partes más el despacho.
- **Cómo se calcula la comisión.** Cada línea guarda el porcentaje de la categoría de su oferta en el momento
  del pedido: plantas 18%, insumos y sustratos 12%, servicios 15%. Comisión = cantidad × precio × porcentaje,
  redondeada al peso. La de la parte es la suma de sus líneas. Lo propio del vivero lleva 0%. Si después
  cambia un porcentaje, los pedidos hechos conservan el suyo.
- **Qué entra en una liquidación.** Las partes de un proveedor asociado que quedaron **Entregadas o
  Realizadas en el mes elegido**, de pedidos **pagados** y no cancelados. Se paga lo vendido menos la
  comisión. Al confirmarla, esas partes pasan a Liquidada: no se editan ni vuelven a entrar. Un error se
  corrige con un ajuste vinculado que autoriza otra persona.
- **Qué pasa con una parte rechazada.** Deja de cobrarse y, si había reservado stock o cupo, lo devuelve. El
  resto del pedido sigue. Ventas puede proponer otra oferta de la misma categoría, de otro proveedor; la
  clienta ve el cambio de plazo y de precio, y decide. Si acepta, la parte vuelve a Pendiente con el
  proveedor nuevo y la versión anterior queda guardada. Si no, sigue rechazada.

## Qué está simulado y qué no

**Todo es una simulación con datos sintéticos.** No hay backend ni base de datos, no se cobra
nada, no se envían correos ni mensajes, no hay mapas ni IA, y no se contacta a nadie. «Compartir por
WhatsApp» es un enlace común: abre WhatsApp con el texto escrito y lo manda la persona, si quiere.

- Los datos del negocio se guardan **solo en el localStorage de este navegador**, en la clave propia
  `raiz-local-vivero`, como una instantánea versionada (`schemaVersion: 2`, revisión, entidades, eventos y
  comandos aplicados). Primero se guarda y recién después se muestra el éxito.
- El carrito es un borrador de la pestaña (`sessionStorage`): sobrevive a una recarga, pero no es
  dato del negocio.
- El pago de la clienta se marca a mano (Ventas → pedido → «Marcar como pagado»).
- Es una demo de una sola sesión de edición: **no hay exclusión entre computadoras**. Entre
  pestañas del mismo navegador, cada operación lleva la revisión que la persona tenía en
  pantalla y se rechaza si quedó vieja.
- Proveedores, personas, correos (`@example.com`), RUT y pedidos son inventados. El catálogo,
  los precios, las comisiones y las reglas son los del encargo.

## Cómo se preparan los datos sintéticos

La primera vez que se abre la app (si no existe la clave `raiz-local-vivero`) se arma la
semilla en [`src/dominio/semilla.ts`](src/dominio/semilla.ts), con el vivero propio, 5 proveedores
asociados, las 14 ofertas y **18 clientes**:

1. Se crean **50 pedidos** de los últimos ~6 meses pasando por **el mismo motor de comandos que
   usa la app**, así todo queda coherente (partes, stock, cupos, correlativos e historial). Las
   fechas se calculan desde el día en que se abre la app, para que el gráfico de 6 meses siempre
   tenga datos.
2. Se fija el stock para que **lo disponible coincida con el catálogo del encargo**, salvo el
   **quillay, que queda con 2 unidades** para ver el límite.
3. Se aplican los **5 comandos del alcance reforzado**, con revisiones consecutivas: dos
   propuestas de reasignación (una queda pendiente y otra la rechaza la clienta), un cierre
   (liquidación de la cuadrilla) y una propuesta de ajuste todavía no aplicada. Se registra
   además **1 comando rechazado** (un pedido de 3 quillayes cuando quedan 2), sin evento de dominio.
4. Del registro de comandos quedan solo esos 6, con sus eventos: explican los antecedentes del
   estado inicial y **no se vuelven a ejecutar al cargar**.

### Cómo reemplazarlos

| Para | Qué hacer |
|---|---|
| Cambiar proveedores, ofertas, precios, stock, clientes, comisiones o sedes | Editar las listas de [`src/dominio/catalogo.ts`](src/dominio/catalogo.ts). Cada id tiene que ser único y cada RUT, válido |
| Cambiar los pedidos de ejemplo | Editar en [`src/dominio/semilla.ts`](src/dominio/semilla.ts) las plantillas de pedidos, los rechazos y los casos especiales del principio |
| Cargar otros datos sin tocar el código | «Exportar copia JSON» en el pie, editar el archivo y elegirlo en «Restaurar una copia…» |

Después de editar el código, `npm run verificar` avisa si quedó una referencia rota o un RUT inválido, y
«Restaurar datos de prueba» carga lo nuevo. Si cambian las cantidades, hay que actualizar también los
números que esperan las pruebas. Solo van datos inventados.

### Valores de partida (iguales sin importar el día en que se abra)

- 50 pedidos; 2 cancelados (N.º 34 y N.º 46).
- Partes de pedidos vigentes: **6 Pendientes, 10 Confirmadas, 4 Rechazadas, 2 Listas, 1 Cancelada**
  (el sustrato del N.º 50), y 87 entre Realizadas, Entregadas y Liquidadas.
- Panel sin filtros: venta total **$4.959.900 CLP**, comisión **$591.702 CLP**, ticket promedio
  **$110.220 CLP**.
- Quillay: **disponible 2**. El resto de los productos, con el stock del catálogo (lavanda 120,
  salvia 80, etc.).
- Partes rechazadas: `par-41-2` (con una reasignación **pendiente** para Carla), `par-43-2`
  (reasignación **rechazada** por Paula), `par-45-2` y `par-48-1` (sin propuesta: se pueden
  reasignar).
- 3 liquidaciones cerradas: productor de nativas, técnico de riego y cuadrilla. La de la
  cuadrilla (N.º 3) tiene un **ajuste de −$18.000 CLP pendiente**, propuesto por Ana Reyes. Los
  meses que liquida cada una dependen del día en que se abra la app (son meses anteriores).
- Pedido N.º 49 (Tomás Herrera): tiene 2 quillayes **pendientes** de confirmar.
- Pedido N.º 41 (Carla Fuentes): su instalación de riego está **Confirmada** a $85.000 CLP.

## Validación del RUT

Cada proveedor y cada cliente tiene un RUT. Los de ejemplo son inventados, pero válidos. La regla está
en [`src/dominio/rut.ts`](src/dominio/rut.ts) y controla dos cosas:

1. **Formato:** uno o dos dígitos, punto, tres dígitos, punto, tres dígitos, guion y dígito
   verificador: `12.345.678-5`. El verificador es un número o una `K` mayúscula. Sin puntos, sin guion,
   con `k` minúscula o con un cero adelante no se acepta.
2. **Dígito verificador (módulo 11):** de derecha a izquierda, cada cifra se multiplica por 2, 3, 4, 5,
   6, 7 y se vuelve a empezar por 2. Se suman los resultados y se calcula 11 − (suma mod 11). Si da 11,
   el dígito es `0`; si da 10, es `K`; si no, es ese número.

Ejemplo con `15.234.567-4`: 7×2 + 6×3 + 5×4 + 4×5 + 3×6 + 2×7 + 5×2 + 1×3 = 117. 117 mod 11 = 7, y
11 − 7 = **4**. Coincide, así que es válido.

**Cuándo se valida:**

- **Al agregar o editar un proveedor** (Administración → Proveedores). Además, el RUT no puede ser el de
  otro proveedor. Si algo no sirve, no se guarda nada y el formulario queda como estaba.
- **Al abrir los datos guardados y al restaurar una copia**, para proveedores y clientes. Si un solo RUT
  no es válido, o dos proveedores tienen el mismo, la copia se rechaza entera y los datos actuales no
  cambian. Los clientes son datos de ejemplo y no tienen formulario, así que su RUT se controla acá.

**Cómo comprobarlo en el formulario:** entrar como Ana → Proveedores → «Agregar proveedor» y completar
nombre, rubro, correo y comuna. Con cada RUT:

| RUT | Qué responde |
|---|---|
| `15234567-4` | «El RUT tiene que tener el formato 12.345.678-5…» |
| `15.234.567-5` | «El dígito verificador del RUT 15.234.567-5 no corresponde a ese número.» |
| `77.444.555-2` | «El RUT 77.444.555-2 ya es de Técnico de riego.» |
| `11.111.111-1` | Se guarda. El proveedor aparece en la lista y en el selector del inicio |

**Cómo comprobarlo en una copia:** en el pie de cualquier pantalla, «Exportar copia JSON». Abrir el archivo con un
editor de texto, cambiar `15.234.567-4` por `15.234.567-5` y guardarlo. En «Restaurar una copia…», elegir
ese archivo: aparece «Esta copia no se puede restaurar. No se cambió nada» y el motivo, «El cliente
cli-carla tiene un RUT inválido: «15.234.567-5»». Las pruebas están en
[`src/test/rut.test.ts`](src/test/rut.test.ts),
[`src/test/proveedores.test.ts`](src/test/proveedores.test.ts) y
[`src/test/persistencia.test.ts`](src/test/persistencia.test.ts).

## Cómo restaurar los datos de prueba

- Desde la app: **Administración → Ajustes → «Restaurar datos de prueba»** (pide confirmación). Reemplaza
  solo lo que guardó esta app; no toca los datos de otras páginas.
- O desde la consola del navegador (F12 → Console):
  ```js
  localStorage.removeItem("raiz-local-vivero");
  ```
  y recargar la página.

## Recorrido de demostración por etapas

Lleva unos 10 minutos, con los datos de prueba recién restaurados. Sigue el caso resuelto del encargo de
punta a punta.

| Etapa | Quién | Qué hacer | Qué se ve |
|---|---|---|---|
| 1. Reponer | Productor de nativas del secano | Mis ofertas → Quillay → Cantidad `4`, motivo «Reposición» → «Registrar movimiento de stock» | Disponible pasa de 2 a 6 |
| 2. Pedir | Carla Fuentes | Catálogo: 10 lavandas, 6 quillayes y 1 instalación de riego → Carrito → Despacho a O'Higgins, comuna y dirección → «Confirmar pedido» | Pedido N.º 51, **3 partes**, total **$219.400 CLP**, despacho gratis |
| 3. Confirmar | Vivero propio, Productor de nativas y Técnico de riego | Mis partes → Pendientes → pedido N.º 51 → «Confirmar» | Las 3 partes Confirmadas. En el catálogo, el quillay pasa a «Sin stock» y la lavanda baja a 110 |
| 4. Cumplir | Vivero y nativas: «Marcar lista». Técnico: «Marcar realizada». Beto Díaz (Ventas): «Marcar entregada» en las dos Listas y «Marcar como pagado» | Pestaña Confirmadas; Pedidos → N.º 51 | Pedido **Completo** y Pagado |
| 5. Liquidar | Ana Reyes | Liquidaciones → Productor de nativas y el **mes actual** (al abrir está elegido el anterior) → «Confirmar liquidación» → «Sí, confirmar». Después, lo mismo con Técnico de riego | La parte de nativas figura con neto **$73.308** y la del técnico con **$72.250**. Las dos pasan a Liquidada |
| 6. Controlar | Ana Reyes | Métricas | «✓ Venta, comisión y partes por estado coinciden…» |
| 7. Reasignar | Carla Fuentes | Mis pedidos → N.º 41 → revisar la propuesta → «Aceptar el cambio» | La parte pasa a versión 2 con otro proveedor, y la anterior queda en «Versiones anteriores» |
| 8. Congelar | Ana Reyes | Ofertas → Técnico de riego → Instalación → precio `95000`. Después, Pedidos → N.º 41 | El pedido hecho sigue en $85.000 y dice «Precio congelado» |
| 9. Recuperar | Cualquiera | En el pie: «Exportar copia JSON» y después «Restaurar una copia…» con ese archivo | Dice qué trae y pide confirmar antes de reemplazar |

## Conciliación manual de un caso completo

Es el pedido N.º 51 del recorrido. Cada cuenta se puede hacer a mano y comparar con la pantalla indicada.

**1. Del carrito al total** (Mis pedidos → N.º 51 → «Total del pedido»)

| Parte | Cuenta | Bruto |
|---|---|---|
| Vivero propio | 10 × $4.500 | $45.000 |
| Productor de nativas | 6 × $14.900 | $89.400 |
| Técnico de riego | 1 × $85.000 | $85.000 |
| Suma de las partes | 45.000 + 89.400 + 85.000 | $219.400 |
| Despacho | $219.400 llega a $100.000: gratis | $0 |
| **Total** | | **$219.400** |

**2. De cada parte a su neto** (Ventas → Pedidos → N.º 51)

| Parte | Comisión | Neto para el proveedor |
|---|---|---|
| Vivero propio | 0% = $0 | $45.000, que quedan en el vivero: no se liquida |
| Productor de nativas | $89.400 × 18% = $16.092 | 89.400 − 16.092 = **$73.308** |
| Técnico de riego | $85.000 × 15% = $12.750 | 85.000 − 12.750 = **$72.250** |

**3. Reparto del dinero:** lo que paga la clienta tiene que ser igual a lo que queda en cada lado.

| Destino | Monto |
|---|---|
| Vivero: venta propia $45.000 + comisiones $16.092 + $12.750 | $73.842 |
| Productor de nativas | $73.308 |
| Técnico de riego | $72.250 |
| **Suma = total del pedido** | **$219.400** ✓ |

**4. Contra la liquidación y el CSV** (Ana → Liquidaciones → abrir la recién cerrada): la fila del pedido
N.º 51 trae el mismo bruto, comisión y neto que el paso 2. Si ese mes había otras partes del proveedor,
también figuran: la suma de las filas da el total de la ficha y la fila «Total» del CSV. La pantalla lo
controla en «Conciliación».

**5. Contra las métricas:** con los datos de prueba recién restaurados, la venta total es $4.959.900 y la
comisión $591.702. Al confirmar las tres partes pasan a $5.179.300 (+ $219.400) y $620.544 (+ $28.842).
Cumplir y liquidar no las cambia.

## Cómo comprobar los criterios de aceptación

Partiendo de los datos de prueba recién cargados. «Entrar como X» = inicio → elegir a X (o
«Cambiar rol» arriba a la derecha).

1. **Una parte por proveedor; total = partes + despacho.** Entrar como Carla → Catálogo →
   agregar 10 lavandas, 2 quillayes y 1 instalación de riego → Carrito → elegir «Despacho»,
   región de O'Higgins, una comuna y una dirección → «Confirmar pedido». El pedido muestra **3
   partes** (Vivero propio, Productor de nativas, Técnico de riego) y «Total del pedido» = suma de
   las partes + despacho (gratis porque pasa los $100.000 CLP).
   - **Caso resuelto del encargo (6 quillayes):** como el encargo pide dejar el quillay en 2,
     primero entrar como «Productor de nativas del secano» → Mis ofertas → Quillay → Cantidad `4`,
     motivo «Reposición» → «Registrar movimiento de stock» (disponible: 6). Después, como Carla:
     10 lavandas, 6 quillayes y 1 instalación → total **$219.400 CLP con despacho gratis**. Como
     Ventas, en ese pedido: nativas $89.400, comisión 18% $16.092, **neto $73.308**; técnico de
     riego $85.000, comisión 15% $12.750, **neto $72.250**; vivero propio $45.000, comisión 0%.
2. **Comisión por categoría; lo propio no se liquida.** Como Ventas, abrir cualquier pedido: cada
   parte muestra «Comisión del vivero (18% / 12% / 15%)» según la categoría, y la del Vivero
   propio dice 0%. En Administración → Liquidaciones, el Vivero propio no aparece en la lista de
   proveedores («lo propio no genera liquidación»). Los porcentajes están en Administración →
   Comisiones.
3. **Confirmar descuenta stock o cupo; rechazar lo devuelve.** Como Carla, el catálogo dice
   «Quillay — Disponible: 2». Entrar como Productor de nativas → Mis partes → Pendientes → pedido
   N.º 49 → «Confirmar». El catálogo pasa a **«Sin stock»** y ya no deja agregarlo. Volver al
   proveedor → pestaña Confirmadas → «Rechazar» (con motivo) → el quillay vuelve a «Disponible: 2».
   En servicios, el catálogo y el carrito muestran «Cupo semana del …: quedan X de Y»; cada semana
   (lunes a domingo) tiene su propio cupo.
4. **Reasignar una parte rechazada; la clienta ve el cambio de precio.** Entrar como Carla → Mis
   pedidos → N.º 41: la parte del quillay rechazada tiene una propuesta con la tabla «Antes /
   Propuesta» (proveedor, oferta, plazo y total) y la frase «Baja $4.800 CLP: de $29.800 CLP a
   $25.000 CLP». «Aceptar el cambio» crea la **versión 2** de la parte con el proveedor nuevo y
   deja la anterior en «Versiones anteriores». Para crear una propuesta: como Ventas → Pedidos →
   «Solo con partes rechazadas» → N.º 45 o N.º 48 → «Reasignar a otra oferta»: solo ofrece ofertas
   de la **misma categoría** y compara disponibilidad, plazo y total antes de enviarla.
5. **Solo entran partes Entregadas o Realizadas de pedidos pagados; una liquidada no vuelve a
   entrar.** Como Ana → Liquidaciones → elegir proveedor y mes: la lista muestra solo esas partes.
   Si en ese mes hay partes entregadas de pedidos sin pagar (la semilla tiene dos: N.º 13, con
   nativas y cuadrilla, y N.º 31, con suculentas; el mes depende del día en que se cargó), aparecen en el cuadro «No entran» con el motivo «El pedido todavía no está pagado».
   «Confirmar liquidación» → «Sí, confirmar» → las partes pasan a **Liquidada**. Al volver a elegir el mismo
   proveedor y mes: «no tiene partes para liquidar».
6. **Despacho.** En el carrito: retiro en sede = gratis. Despacho con menos de $100.000 CLP:
   O'Higgins $8.000, Región Metropolitana $15.000, resto del país $25.000 (debajo de las opciones
   dice cuánto falta para que sea gratis). Desde $100.000 CLP: «Despacho gratis».
7. **Servicios con 5 días de anticipación.** En el carrito, poner la fecha del servicio a menos
   de 5 días: aparece «Los servicios se piden con 5 días de anticipación: la primera fecha posible
   es el …» y «Confirmar pedido» queda deshabilitado.
8. **El panel coincide con los listados.** Como Ana → Métricas → elegir un mes y/o un proveedor:
   debajo de «Partes por estado» dice **«✓ Venta, comisión y partes por estado coinciden con la
   suma del listado…»**. «Ver estos pedidos en el listado →» abre Pedidos con los mismos filtros:
   el «Resumen de lo listado» muestra la misma venta, comisión y partes por estado.
9. **Los datos siguen al recargar; todo se usa a 360 px.** Hacer cualquier cambio y recargar
   (F5): sigue ahí. Para el celular: F12 → ícono de dispositivo → ancho 360. Ninguna pantalla se
   desborda; la tabla de cada liquidación pasa a fichas.
10. **Proveedor y comisión congelados.** Como Ana → Ofertas → proveedor «Técnico de riego» →
    Instalación de riego → precio `95000` → «Revisar cambio de precio» → «Confirmar precio
    nuevo»: pasa a **versión 2** y el historial de precios conserva $85.000 (versión 1). En
    Pedidos → N.º 41, la instalación **Confirmada sigue en $85.000 CLP** y dice «Precio congelado
    (versión 1 de la oferta). Hoy la oferta cuesta $95.000 CLP (versión 2)». Un pedido nuevo usa
    $95.000. (Las reasignaciones también registran versión nueva y guardan la anterior.)
11. **Mismo id y mismos datos: un solo efecto.** Como Ana → Historial → Comandos: en cualquier
    comando aplicado, «Prueba: reenviar igual» responde «no hubo un segundo efecto. Devolvió el
    mismo resultado» y la revisión no cambia. «Prueba: reenviar con otros datos» responde «ya se
    registró con otros datos» y la revisión tampoco cambia. En la app, un doble clic reusa el
    mismo id y avisa que «no se aplicó dos veces».
12. **Revisión desactualizada o requisito inválido.** *Revisión:* abrir la app en dos pestañas
    como Proveedor «Vivero propio» → Mis ofertas → Lavanda. En la pestaña A escribir un precio y
    «Revisar cambio de precio» (sin confirmar). En la pestaña B cambiar y confirmar otro precio.
    Volver a A → «Confirmar precio nuevo»: «La oferta Lavanda cambió mientras la mirabas: tenías
    la revisión 1 y ahora es la 2…» y no se guarda nada. *Requisito:* como proveedor, «Rechazar»
    una parte sin escribir el motivo → «No se guardó. Contanos por qué rechazás la parte.» y la
    parte sigue igual; o, con el quillay en «Sin stock», confirmar otra parte de quillay → «No se
    puede confirmar. Quillay: sin stock.»
13. **Fallo de guardado, migración y copia inválida.** Como Ana → Ajustes → tildar «Simular
    fallo del próximo guardado» (aparece un aviso arriba en todas las pantallas). Cambiar de rol
    a una clienta (sin recargar), armar un carrito y confirmar: **«No se guardó… No se perdió
    nada»**, el carrito queda intacto, y «Reintentar» guarda **una sola vez** (Historial: un solo
    comando). El fallo simulado vive en la memoria de la pestaña: se pierde si se recarga.
    *Migración:* Ajustes → «Descargar copia v1» → en el pie, «Restaurar una copia…» con esa copia → dice
    «Formato v1: se va a migrar a v2… conservando ids y cantidades» → «Sí, restaurar» → mismos
    pedidos e ids, revisión 1. *Copia inválida:* «Descargar copia inválida» → elegirla → «Esta
    copia no se puede restaurar. No se cambió nada» con el motivo (una referencia inexistente). Lo
    mismo pasa con un archivo cortado a mano.
14. **Historial y ajustes vinculados.** Como Ana → Liquidaciones → N.º 3 → el ajuste de −$18.000
    pendiente avisa que lo propuso ella y no deja autorizarlo («Quien crea una propuesta no puede
    decidirla»). Entrar como Rocío Vidal → «Autorizar»: el **neto cerrado no cambia**, el ajuste
    queda abajo como registro vinculado y aparece «Neto con ajustes». Las partes guardan sus
    versiones anteriores y las líneas su precio y comisión aplicados; Historial muestra comandos y
    eventos con quién, cuándo y sobre qué revisión.
15. **Resúmenes y exportaciones concilian; nada de 0% ni promedio 0 sin datos.** Liquidación →
    «Conciliación: ✓ La ficha coincide con la suma de sus líneas, con las partes liquidadas y con
    el CSV»; «Descargar CSV» trae las mismas cifras. Métricas concilia con el listado (punto 8).
    En Métricas, elegir un mes sin ventas (por ejemplo, el más antiguo de la lista): ticket
    promedio, reparto propio/terceros y top 5 dicen **«Sin datos»** (no «0%» ni «$0» de promedio).
    Lo mismo vale para la tasa de rechazo y las horas de confirmación de un proveedor que todavía
    no respondió ninguna parte.
16. **Repositorio y README.** Este repositorio, con este README y la URL de GitHub Pages de
    arriba.

### Otras funciones del alcance

- **Buscador y filtros del catálogo.** Como Carla → Catálogo: escribir `coligue` (sin diéresis) muestra el
  cerco de coligüe, y `tecnico de riego` las dos ofertas de ese proveedor. «Solo bajo consumo de agua» muestra 11
  de las 14 ofertas; sumándole «Servicios de instalación» queda solo la instalación de riego. Con
  `palmera` aparece «No hay ofertas con estos filtros» y el botón para limpiarlos.
- **Alta de una oferta.** Como «Productor de nativas del secano» → Mis ofertas → «Agregar oferta». Si se
  envía vacía, avisa todo lo que falta y no guarda. Completa, aparece enseguida en el catálogo.
- **Pausa.** En cualquier oferta, «Pausar oferta»: sale del catálogo y de las opciones de reasignación, y
  si ya estaba en un carrito no deja confirmar. Los pedidos hechos no cambian. «Reactivar oferta» la
  devuelve.
- **Cancelar una parte no confirmada.** Como Tomás → Mis pedidos → N.º 49 → en la parte del Técnico de
  riego, «Cancelar esta parte», escribir el motivo y «Confirmar cancelación»: la parte queda **Cancelada**
  y el total baja de $159.800 a $74.800 CLP. El N.º 50, de Inés, ya trae una parte cancelada. Las partes
  Confirmadas no tienen el botón.
- **Compartir por WhatsApp.** En cualquier pedido de la clienta, «Ver el texto» muestra lo que se va a
  compartir y «Compartir por WhatsApp» lo abre ya escrito.
- **Copia en el pie.** «Exportar copia JSON» y «Restaurar una copia…» están al pie de todas las pantallas.
  La copia se revisa entera y, si sirve, dice qué trae y pide confirmación.
- **Navegador que bloquea localStorage.** Bloquear los datos de este sitio (en Chrome, en
  `chrome://settings/content/siteData`, agregar el sitio a los que no pueden guardar datos) y recargar: la app
  abre con los datos de prueba y un aviso arriba, «Este navegador no deja guardar datos…». Cualquier cambio
  responde «No se guardó».

## Decisiones tomadas donde el encargo no lo dice o se contradice

- **Quillay en 2 frente al caso de 6 quillayes.** El encargo pide las dos cosas. Se respeta la
  semilla (quillay en 2) y el caso se reproduce reponiendo stock como proveedor (punto 1). Las
  pruebas automáticas verifican el caso exacto.
- **Lovable / GitHub.** El stack del encargo menciona Lovable; el criterio 16 acepta GitHub o
  Lovable. Se entrega en GitHub con React, Tailwind y localStorage, como pide el stack, para poder
  correr las pruebas de dominio (idempotencia, migración, fallo de guardado).
- **Pendiente no reserva.** Como dice el encargo, *confirmar* una parte descuenta stock o cupo.
  Una parte pendiente no reserva: si al confirmar ya no alcanza, se rechaza con el motivo.
- **Rechazar una parte confirmada** también se permite (y devuelve lo reservado).
- **Quién marca cada estado:** el proveedor confirma, rechaza y marca Lista o Realizada; Ventas
  marca Entregada y el pago; Administración liquida.
- **Estado del pedido** derivado de sus partes (Enviado, En curso, Completo); Cancelado se marca a
  mano y solo si ninguna parte está Entregada, Realizada o Liquidada.
- **Parte cancelada:** el encargo pide cancelar partes no confirmadas, pero su lista de estados no tiene
  uno para eso. Se agregó **Cancelada**. Solo la cancela la clienta del pedido, solo si está Pendiente, y
  es final. No cuenta como rechazo del proveedor. Si es la última que queda, se cancela el pedido completo.
- **Despacho:** se calcula y se congela al confirmar el pedido. No cambia aunque después se rechace o se
  cancele una parte. Las rechazadas no se cobran mientras no se reasignen; las canceladas, nunca.
- **Resumen para WhatsApp:** lleva estados, proveedores, ofertas y montos, pero no la dirección, el correo
  ni el RUT.
- **Servicios:** solo con despacho a una comuna de O'Higgins; el cupo es el de la semana de la
  fecha del servicio.
- **Reasignación:** la propone Ventas y la decide la clienta. Todas las líneas de la parte pasan a
  un mismo proveedor nuevo, **distinto del que la rechazó**, con ofertas de la misma categoría y
  las mismas cantidades.
- **Bajo consumo de agua:** llevan la marca las plantas (es lo que vende el vivero), el riego por goteo, el
  hidrogel y el sustrato para jardín seco. No la llevan el cerco, el camino ni la asesoría.
- **Oferta pausada:** no se puede pedir ni usar como reemplazo, pero el proveedor puede seguir confirmando
  las partes que ya tenía. Una propuesta enviada antes de la pausa se puede aceptar.
- **Oferta nueva:** la categoría define su comisión y si lleva stock (plantas e insumos) o cupo semanal
  (servicios).
- **Comisión:** se redondea al peso por línea; se congela en cada línea al confirmar el pedido.
  Kit de riego = insumos (12%).
- **Rubro y comisión del proveedor:** el rubro es una de las tres categorías y la ficha muestra su
  comisión, que se cambia en Comisiones. Cada línea usa la de la categoría de su oferta: el técnico de
  riego es de servicios (15%), pero su kit paga 12%.
- **Venta (métricas y listados):** partes Confirmadas o posteriores de pedidos no cancelados, sin
  despacho, por mes de creación del pedido.
- **Copia en el pie y Ajustes:** el encargo pide la copia en el pie, sin una pantalla adicional, y «Restaurar
  datos de prueba» en ajustes. Ajustes reúne ese botón y las herramientas para probar fallos.
- **18 clientes en el inicio:** se ven los cinco que usa este README y el resto queda en «Ver los otros 13
  clientes», para no alargar la pantalla en el celular.
- **Montos:** «$45.000 CLP», para que no se lean como dólares ni pesos argentinos.
- **Pedidos de la semilla y eventos:** solo los 6 comandos del alcance reforzado tienen eventos;
  los pedidos de la semilla se informan como «sin eventos» en la reconstrucción, en vez de
  mostrarlos como coincidencia. Si una de sus partes cambia después, se compara el estado y se aclara
  que el monto viene de los datos de ejemplo.

## Limitaciones de la demo

- **No hay identidad ni permisos reales:** cualquiera que use el navegador entra con cualquier rol.
- **Los datos viven en un solo navegador.** No se comparten entre computadoras ni entre personas, y se
  pierden si se borran los datos del sitio. La copia JSON es el único respaldo.
- **Dos pestañas del mismo navegador** se sincronizan y se controlan por revisión; dos computadoras, no.
- **No hay cobros, devoluciones, correos ni avisos.** El pago se marca a mano. Si se cancela algo ya pagado,
  la devolución se arregla fuera de la app.
- **Las fechas de los datos de prueba son relativas** al día en que se cargan: los meses de las liquidaciones
  y del gráfico cambian según cuándo se abra.
- **El espacio es el de localStorage** (unos 5 MB). Si se llena, la app avisa y no guarda a medias.
- **Los clientes no se pueden dar de alta desde la app:** son los 18 de prueba.
- **El enlace de WhatsApp** necesita que la persona tenga WhatsApp o WhatsApp Web.

## Identidad visual

Paleta del encargo, usada tal cual: verde salvia `#5E7A4E` (acciones y estados confirmados),
ocre de maicillo `#C9A66B` (acentos, estados en espera y foco del teclado), fondo `#F6F3EC`,
verde oscuro `#2F4A3A` (encabezado y títulos), terracota `#B5523B` (rechazos y alertas) y tinta
`#23261F` (texto). Tipografías: Fraunces (títulos) y Manrope (texto). Los estados siempre llevan
color **y** texto.

Para que todo se lea bien (contraste y daltonismo) se agregaron **tonos derivados de la misma
paleta**, solo donde hacía falta:

| Tono | Dónde | Por qué |
|---|---|---|
| `#8A3A28` (terracota oscura) | Texto sobre fondos terracota claros (estado «Rechazada», avisos de error) | Como texto sobre su propio fondo claro, la terracota del encargo da 4,05:1, debajo del mínimo de 4,5:1; este tono da 6,3:1 |
| `#5D6257` (piedra) | Texto secundario | Gris cálido con contraste suficiente: 5,7:1 sobre el fondo y 6,3:1 sobre blanco |
| `#3D6A28` y `#C4973A` | Barras de venta y comisión del gráfico de 6 meses | Salvia y ocre más saturados: con los tonos originales, apagados y de luminosidad parecida, las dos series se confunden para personas con daltonismo. Se validaron con un verificador de paletas; el gráfico lleva además leyenda y una tabla con los mismos números |
| `#9FB98C` | Hoja clara del ícono de la pestaña | Salvia aclarado para que la hoja se distinga sobre el verde oscuro |

## Stack y estructura

React 19 + TypeScript + Vite + Tailwind CSS v4, React Router (`HashRouter`, para que funcione en
GitHub Pages sin configuración de servidor) y localStorage. Pruebas con Vitest y Testing Library.

```
src/dominio/     reglas, comandos, persistencia, semilla y métricas (sin React, probado)
src/estado/      conexión con React: guardar primero, reintentar con el mismo id
src/componentes/ piezas de interfaz
src/pantallas/   pantallas por rol
src/test/        pruebas
```

## Pruebas y resultados observados

```bash
npm test             # solo las pruebas
npm run verificar    # borra el caché, compila y corre las pruebas
```

Las reglas se prueban con una fixture aislada, [`src/test/fixture.ts`](src/test/fixture.ts): el catálogo del
encargo, sin pedidos y separado de los datos de la app, con el reloj fijo en el lunes 30/11/2026 a las 12:00
de Santiago. El caso «proveedor y comisión congelados» se arma ahí.

**Última corrida de `npm run verificar`: 02/12/2026, en Windows 11.** Compiló sin errores y pasaron **139 de
139 pruebas** en 11 archivos, sin ninguna salteada:

| Archivo | Pruebas | Qué cubre |
|---|---|---|
| `motor.test.ts` | 38 | Caso resuelto exacto, «proveedor y comisión congelados», stock y cupo, despacho, anticipación, comandos repetidos, revisión desactualizada, liquidaciones, ajustes y métricas |
| `ofertas.test.ts` | 20 | Alta y pausa de ofertas, buscador y filtros |
| `persistencia.test.ts` | 18 | Fallo del guardado con reintento, migración v1 a v2 y copias inválidas |
| `semilla.test.ts` | 16 | Cantidades de los datos de prueba y su conciliación |
| `proveedores.test.ts` | 13 | Alta y edición de proveedores, RUT repetido |
| `mis-pedidos.test.ts` | 11 | Cancelación de partes y resumen para WhatsApp |
| `rut.test.ts` | 11 | Formato y dígito verificador |
| `catalogo.test.ts` | 6 | El catálogo es el del encargo |
| `pie-y-bloqueo.test.tsx` | 4 | Copia desde el pie y navegador que bloquea localStorage |
| `inicio.test.tsx` | 1 | Selector de rol y aviso de acceso local |
| `grafico.test.ts` | 1 | Escala del gráfico |
