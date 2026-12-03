# Especificación del dominio

Reglas de Raíz Local en un solo lugar: qué se guarda, por qué estados pasa, cómo se calcula y
por qué una operación se acepta completa o se rechaza completa. El código que las aplica está en
[`src/dominio/`](src/dominio); cada sección dice en qué archivo.

1. [Entidades y relaciones](#1-entidades-y-relaciones)
2. [Unidades](#2-unidades)
3. [Estados](#3-estados)
4. [Reglas de cálculo](#4-reglas-de-cálculo)
5. [Por qué una operación se acepta o falla](#5-por-qué-una-operación-se-acepta-o-falla)
6. [Proveedor y comisión congelados](#6-proveedor-y-comisión-congelados)

## 1. Entidades y relaciones

Archivo: [`tipos.ts`](src/dominio/tipos.ts).

| Entidad | Qué es | Se relaciona con |
|---|---|---|
| **Proveedor** | El vivero propio o un asociado. Tiene nombre, RUT (único entre proveedores), rubro, correo y comuna | Tiene muchas ofertas, partes y liquidaciones |
| **Cliente** | Quien compra. Tiene nombre, correo y RUT | Tiene muchos pedidos |
| **Actor** | Persona de prueba que hace las operaciones, con un rol (cliente, proveedor, ventas o administración) | El de rol cliente representa a un cliente; el de rol proveedor, a un proveedor |
| **Oferta** | Producto o servicio con categoría, unidad, plazo, marca de bajo consumo de agua y, si es servicio, cupo semanal. Puede estar activa o pausada | Es de un proveedor. Tiene una o más **versiones de precio**; la última es la vigente |
| **Ingreso de stock** | Entrada o descuento de unidades de un producto, con motivo | Es de una oferta de tipo producto |
| **Pedido** | Compra de un cliente: entrega, costo de despacho, pago y cancelación | Es de un cliente. Tiene **una parte por proveedor** |
| **Parte** | Lo que le toca a un proveedor dentro de un pedido | Es de un pedido y de un proveedor. Tiene una o más **líneas** y un historial de versiones anteriores |
| **Línea** | Oferta pedida, con cantidad, precio y comisión congelados | Está dentro de una parte y apunta a una oferta y a su versión de precio |
| **Propuesta** | Cambio que una persona propone y otra decide: reasignación o ajuste | Apunta a una parte (reasignación) o a una liquidación (ajuste) |
| **Liquidación** | Cierre de lo que se le paga a un proveedor por un mes | Es de un proveedor. Incluye una o más partes |
| **Ajuste** | Corrección autorizada de una liquidación cerrada | Es de una liquidación y sale de una propuesta aceptada |
| **Configuración** | Comisiones, despacho, anticipación de servicios y zona horaria | Es única |
| **Comando** | Operación pedida: id, tipo, entidad, actor, instante, revisión esperada y datos | Es de un actor. Si se aplica, genera uno o más eventos |
| **Evento** | Lo que pasó: estado anterior y nuevo, efecto y motivo | Es de un comando |

**Tres clases de dato que no se mezclan:**

- **Editable:** lo cambia un comando (precio vigente, cupo, porcentaje de comisión, datos de un proveedor,
  estado de una parte).
- **Derivado:** se calcula cada vez y no se guarda (stock disponible, cupo de la semana, estado del
  pedido, totales, métricas). No hay contadores que puedan separarse de sus registros.
- **Histórico:** se fija una vez y no se reescribe (precio, proveedor y comisión de cada línea,
  versiones anteriores de una parte, liquidaciones cerradas).

**Revisión y versión no son lo mismo.** La *revisión* sube con cada cambio de un registro y sirve
para detectar que alguien decidió mirando datos viejos. La *versión* de una parte sube solo cuando
una reasignación reemplaza su proveedor y sus líneas; la de una oferta, cuando cambia el precio.

### Formato de los ids

Los ids no se reutilizan. Los que crea la app siguen la numeración de los que ya existen.

| Registro | Formato | Ejemplo |
|---|---|---|
| Pedido | `ped-` + número visible | `ped-41` |
| Parte | `par-` + pedido + orden | `par-41-2` |
| Línea | `lin-` + pedido + orden | `lin-41-1` |
| Propuesta, liquidación, ajuste, ingreso de stock y evento | `prop-`, `liq-`, `aj-`, `ing-` o `ev-` + número | `liq-3` |
| Proveedor y oferta | Nombre corto en los de prueba, número en los nuevos | `prov-nativas`, `of-1` |
| Cliente | `cli-` + nombre corto | `cli-carla` |
| Actor | `act-` + el id del cliente o proveedor que representa; los del vivero, su rol | `act-cli-carla`, `act-ventas` |
| Comando | `op-` + momento + azar, creado antes de enviarlo para poder reintentar con el mismo. Los seis de los datos de prueba son `cmd-semilla-` + número | `op-mx6orxz8-j3i551` |

### Reglas que nunca se rompen

1. Cada pedido tiene una parte por proveedor al confirmarse, y su total es la suma de las partes que se
   cobran más el despacho.
2. El stock disponible nunca queda por debajo de cero y ninguna semana pasa su cupo: una operación que lo
   causaría se rechaza.
3. El precio, la versión y la comisión de una línea no cambian. Un reemplazo crea una versión nueva de la
   parte y guarda la anterior.
4. Una parte está en una sola liquidación, como mucho. Liquidada y Cancelada son finales.
5. Lo propio del vivero lleva 0% de comisión y no se liquida.
6. Quien crea una propuesta no la decide.
7. Un id de comando produce un solo efecto.
8. Una operación se aplica completa, con la revisión global + 1 y al menos un evento, o no cambia nada.
9. Todos los ids son únicos y todas las referencias existen. Una copia que no lo cumple se rechaza entera.

## 2. Unidades

Archivos: [`dinero.ts`](src/dominio/dinero.ts), [`reloj.ts`](src/dominio/reloj.ts).

| Dato | Unidad | Ejemplo |
|---|---|---|
| Montos | Pesos chilenos, enteros | `45000` → «$45.000 CLP» |
| Comisión | Puntos básicos, enteros (100 = 1%) | `1800` → «18%» |
| Cantidad | Entero mayor que cero, en la unidad de la oferta | 10 bolsas de 3 litros, 12 metros cuadrados |
| Stock | Unidades de la oferta | 120 bolsas |
| Cupo | Unidades de la oferta **por semana**, de lunes a domingo | 40 metros lineales por semana |
| Plazo y anticipación | Días corridos | 5 días |
| Instante | Fecha y hora ISO 8601 en UTC | `2026-11-30T15:00:00.000Z` |
| Fecha de servicio | Día de calendario `AAAA-MM-DD` | `2026-12-07` |
| Período | Mes `AAAA-MM` | `2026-11` |
| RUT | Texto `12.345.678-5`, validado (ver el [README](README.md#validación-del-rut)) | `76.555.666-K` |

Los días, semanas y meses se calculan siempre en la zona `America/Santiago`, no en la hora de la
computadora.

## 3. Estados

Archivos: [`transiciones.ts`](src/dominio/transiciones.ts), [`reglas.ts`](src/dominio/reglas.ts).

### Parte

Lo que no figura en esta tabla se rechaza. Administración también puede hacer lo que dice
«Proveedor» o «Ventas».

| Desde | Hacia | Quién | Condición | Stock o cupo |
|---|---|---|---|---|
| — | Pendiente | Cliente | Confirma el pedido | No reserva |
| Pendiente | Confirmada | Proveedor | Alcanza el stock o el cupo | **Reserva** |
| Pendiente | Cancelada | Cliente del pedido | Escribe el motivo y queda otra parte sin cancelar | Nada: no había reservado |
| Pendiente | Rechazada | Proveedor | Escribe el motivo | Nada: no había reservado |
| Confirmada | Rechazada | Proveedor | Escribe el motivo | **Devuelve** lo reservado |
| Confirmada | Lista | Proveedor | La parte tiene solo productos | Sigue reservado |
| Confirmada | Realizada | Proveedor | La parte tiene al menos un servicio | Pasa a consumido |
| Lista | Entregada | Ventas | — | Pasa a consumido |
| Rechazada | Pendiente | Cliente | Acepta una reasignación | No reserva hasta que el proveedor nuevo confirme |
| Entregada o Realizada | Liquidada | Administración | El pedido está pagado y la parte entra en la liquidación | Sigue consumido |

**Liquidada** y **Cancelada** son finales. Si el pedido está cancelado, sus partes ya no cambian de estado.

### Pedido

Se deriva de sus partes, salvo Cancelado. Se usa la primera fila que se cumple:

| Estado | Cuándo |
|---|---|
| **Cancelado** | El cliente del pedido, Ventas o Administración lo canceló, con motivo. Solo se puede si ninguna parte está Entregada, Realizada o Liquidada. Libera lo reservado |
| **Enviado** | Todas las partes que no están Rechazadas ni Canceladas están Pendientes |
| **Completo** | Ninguna parte está Pendiente, Confirmada o Lista, y al menos una está Entregada, Realizada o Liquidada |
| **En curso** | Cualquier otro caso |

El **pago** es aparte: lo marca Ventas o Administración a mano, una sola vez, si el pedido no está cancelado.

### Propuesta y liquidación

| Registro | Estados | Quién crea | Quién decide |
|---|---|---|---|
| Propuesta de reasignación | Pendiente → Aceptada o Rechazada | Ventas o Administración | El cliente del pedido |
| Propuesta de ajuste | Pendiente → Aceptada o Rechazada | Ventas o Administración | Administración, **otra persona** que la que la creó |
| Liquidación | Nace cerrada y no se edita | Administración | — |

### Oferta

| Estado | Qué permite | Quién lo cambia |
|---|---|---|
| **Activa** | Se ve en el catálogo, se puede pedir y sirve como reemplazo | Su proveedor o Administración |
| **Pausada** | Nada de eso. Las partes ya pedidas siguen su curso con su precio y comisión | Su proveedor o Administración |

## 4. Reglas de cálculo

Archivos: [`reglas.ts`](src/dominio/reglas.ts), [`liquidacion.ts`](src/dominio/liquidacion.ts),
[`metricas.ts`](src/dominio/metricas.ts).

### Montos

| Resultado | Cálculo |
|---|---|
| Subtotal de línea | cantidad × precio congelado |
| Comisión de línea | subtotal × comisión congelada, redondeada al peso (medio peso hacia arriba) |
| Bruto y comisión de la parte | suma de sus líneas |
| Neto de la parte | bruto − comisión |
| Total del pedido | suma del bruto de las partes que **no están Rechazadas ni Canceladas** + despacho |

**Comisión vigente por categoría:** plantas 18%, insumos y sustratos 12%, servicios de instalación
15%. Lo propio del vivero lleva 0% y no se liquida. La categoría es la de la **oferta**: el rubro del
proveedor es su categoría principal y no cambia la comisión de una línea.

**Despacho:** se calcula con el subtotal de todas las partes al confirmar el pedido y queda fijo, aunque
después se rechace o se cancele una parte.
Retiro en sede, gratis. Desde $100.000 CLP inclusive, gratis. Si no: O'Higgins $8.000, Región
Metropolitana $15.000, resto del país $25.000.

**Caso resuelto del encargo:**

| Parte | Bruto | Comisión | Neto |
|---|---|---|---|
| Vivero propio: 10 lavandas × $4.500 | $45.000 | 0% = $0 | No se liquida |
| Productor de nativas: 6 quillayes × $14.900 | $89.400 | 18% = $16.092 | **$73.308** |
| Técnico de riego: 1 instalación × $85.000 | $85.000 | 15% = $12.750 | **$72.250** |
| **Pedido, con despacho gratis** | **$219.400** | $28.842 | |

### Stock, cupo y servicios

- **Reservado:** partes Confirmadas o Listas de pedidos no cancelados.
- **Consumido:** partes Entregadas, Realizadas o Liquidadas.
- **Stock disponible** = ingresos − reservado − consumido.
- **Cupo disponible de una semana** = cupo semanal − (reservado + consumido con fecha de servicio en
  esa semana). Cada lunes empieza una semana con su propio cálculo.
- **Anticipación:** la primera fecha posible para un servicio es hoy + 5 días, inclusive.
- **Lugar:** los servicios piden despacho a una comuna habilitada de la Región de O'Higgins.

### Liquidación

Entran las partes de un proveedor asociado que cumplen todo esto: están Entregadas o Realizadas,
llegaron a ese estado en el mes elegido, y su pedido está pagado y no cancelado. Al confirmar pasan a
Liquidada, así que no vuelven a entrar. Si un pedido se paga después del cierre, su parte entra en
una liquidación nueva del mismo mes.

**Neto con ajustes** = neto cerrado + suma de los ajustes autorizados. El neto cerrado no cambia.

### Métricas

**Venta** = bruto de las partes Confirmadas, Listas, Realizadas, Entregadas o Liquidadas de pedidos no
cancelados, sin despacho, en el mes en que se creó el pedido.

| Métrica | Cálculo | Si no hay datos |
|---|---|---|
| Comisión ganada | suma de la comisión de esas mismas partes | $0 (es una suma, no un promedio) |
| Venta propia y de terceros | la venta, separada según la parte sea del vivero o de un asociado | «Sin datos» |
| Top 5 ofertas | las cinco con más venta en pesos | «Sin datos» |
| Gráfico | venta y comisión de los últimos 6 meses | Mes en $0 |
| Ticket promedio | venta ÷ pedidos con venta, redondeado al peso | «Sin datos» |
| Tasa de rechazo | partes rechazadas ÷ partes respondidas por el proveedor | «Sin datos» |
| Horas de confirmación | promedio entre que el proveedor recibe la parte y la confirma, con un decimal | «Sin datos» |

La tasa de rechazo y las horas cuentan también las versiones anteriores de cada parte: un rechazo
sigue contando para quien rechazó aunque la parte después pase a otro proveedor.

## 5. Por qué una operación se acepta o falla

Archivos: [`comandos.ts`](src/dominio/comandos.ts), [`persistencia.ts`](src/dominio/persistencia.ts).

**Todo o nada.** Cada operación trabaja sobre una copia de los datos. Si se cumplen todas las
condiciones y el guardado sale bien, la copia reemplaza a los datos anteriores. Si falla una sola, la
copia se descarta: no cambian el stock, los estados, la revisión ni el historial.

1. **¿El id ya se aplicó?** Con los mismos datos, devuelve el mismo resultado sin un segundo efecto.
   Con otros datos, se rechaza.
2. **¿Se reconoce a quien la pide?**
3. **¿Se cumplen las reglas de esa operación?** Que el registro exista, que el rol pueda hacerla, que
   la revisión sea la actual, que el cambio de estado esté permitido, que los datos estén completos y
   que alcance el stock o el cupo. La primera condición que falla es la que se muestra en pantalla.
4. **Se arma el resultado completo:** datos nuevos, revisión global + 1, eventos y el comando.
5. **Se guarda en una sola escritura** y recién después se muestra el éxito.

| Código de rechazo | Cuándo aparece |
|---|---|
| `id-repetido-otros-datos` | El id ya se usó para una operación con otros datos |
| `permiso` | El rol no puede hacerla, o el registro es de otro proveedor o cliente |
| `no-encontrado` | El registro o la oferta no existe |
| `revision-desactualizada` | El registro cambió desde que la persona lo vio, o cambió la lista de partes a liquidar |
| `transicion-invalida` | El cambio de estado no está permitido, el pedido está cancelado o la propuesta ya se decidió |
| `datos-invalidos` | Falta un motivo o un dato, la cantidad o el monto no sirve, el RUT o el correo de un proveedor no es válido o su RUT ya es de otro, o el reemplazo no es de la misma categoría o es del proveedor que rechazó |
| `sin-stock` / `sin-cupo` | No alcanza para **todas** las líneas. No hay confirmaciones parciales |
| `oferta-pausada` | Se pide una oferta pausada, o se la propone como reemplazo |
| `anticipacion` | El servicio se pide con menos de 5 días |
| `comuna-fuera-de-region` | La comuna no es una de las habilitadas en O'Higgins, o se pide un servicio sin despacho a una de ellas |
| `mismo-actor` | Quien creó la propuesta intenta decidirla |
| `guardado-fallido` | El navegador no pudo guardar. El formulario queda como estaba y «Reintentar» usa el mismo id |

Una operación rechazada no genera eventos y no se agrega al registro de comandos. La única que
aparece en Historial es la de los datos de prueba, que el encargo pide mostrar.

**Ejemplo: confirmar una parte con 2 quillayes.**

| Situación | Resultado |
|---|---|
| Hay 2 disponibles | Se acepta: la parte pasa a Confirmada, se reservan los 2, queda un evento y sube la revisión |
| Hay 1 disponible | `sin-stock`: la parte sigue Pendiente y el disponible sigue en 1. No se reserva uno solo |
| Otra pestaña ya la confirmó | `revision-desactualizada`: no se reserva dos veces |
| Doble clic, con el mismo id | Devuelve el primer resultado: una sola reserva |
| Falla el guardado | `guardado-fallido`: no cambia nada y se puede reintentar |

**Copias de respaldo.** Se aplica el mismo criterio. Una copia cortada, de formato desconocido, con ids
repetidos, referencias que no existen, o RUT inválidos o repetidos entre proveedores se rechaza entera. Una copia v1 válida se migra
a v2 (revisión 1, sin eventos ni comandos) conservando ids y cantidades.

## 6. Proveedor y comisión congelados

**La regla:** lo que el cliente aceptó no cambia porque después cambie el catálogo. Solo cambia si
acepta un reemplazo, y lo anterior queda guardado.

**Qué se congela en cada línea al confirmar el pedido:** la oferta y su versión de precio, el nombre,
la unidad, la categoría, la cantidad, el precio unitario, el porcentaje de comisión y, en servicios,
la fecha. El proveedor queda fijado en la parte, y el despacho, en el pedido.

| Si después pasa esto | Pedidos ya hechos | Pedidos nuevos |
|---|---|---|
| El proveedor cambia el precio | Conservan precio y versión | Usan la versión nueva |
| Administración cambia una comisión | Conservan su porcentaje | Usan el porcentaje nuevo |
| El proveedor rechaza su parte | La parte queda Rechazada con sus líneas intactas, a la espera de un reemplazo | — |

**Cómo se reemplaza un proveedor:**

1. La parte tiene que estar **Rechazada**. Una parte Confirmada no se puede reasignar.
2. Ventas compara **disponibilidad, plazo y total**, y propone ofertas de la misma categoría, con las
   mismas cantidades, todas de un mismo proveedor distinto del que rechazó. La parte no cambia todavía.
3. El cliente ve el antes y el después, con la diferencia de precio, y decide.
4. Si **acepta**, la versión anterior (proveedor, líneas, precios, comisiones y motivo del rechazo) pasa
   al historial. La parte sube de versión con el proveedor nuevo y vuelve a Pendiente. El precio es el
   que el cliente vio en la propuesta; la comisión es la vigente al aceptar, y queda congelada.
5. Si **rechaza**, la parte sigue como estaba.
6. Si la parte cambió desde que se hizo la propuesta, aceptar da `revision-desactualizada`.

El despacho no se recalcula al reasignar.

**Ejemplo 1: una oferta más cara no toca una obra aceptada.**

| Momento | Oferta «Instalación de riego» | Obra ya confirmada |
|---|---|---|
| Se confirma el pedido | Versión 1: $85.000 | $85.000, comisión 15% = $12.750, neto $72.250 |
| El técnico sube el precio | Versión 2: $95.000 (la 1 queda en el historial) | **Igual:** $85.000, versión 1, neto $72.250 |
| Entra otro pedido | Versión 2: $95.000 | El pedido nuevo usa $95.000 |

**Ejemplo 2: un reemplazo aceptado conserva el costo anterior.** El productor de nativas rechaza 6
quillayes ($89.400) y el cliente acepta 6 agaves del productor de suculentas ($75.000).

| Versión de la parte | Proveedor | Línea | Bruto | Dónde queda |
|---|---|---|---|---|
| 1 | Productor de nativas | 6 quillayes × $14.900 | $89.400 | Historial de la parte |
| 2 | Productor de suculentas | 6 agaves × $12.500 | $75.000 | Parte vigente, Pendiente |

**Liquidaciones cerradas:** tampoco se reescriben. Una corrección es una propuesta de ajuste que
autoriza otra persona y queda como registro vinculado, con su motivo.

Los dos ejemplos y el caso resuelto se comprueban en [`motor.test.ts`](src/test/motor.test.ts), y en
pantalla con los puntos 1, 4 y 10 del [README](README.md#cómo-comprobar-los-criterios-de-aceptación).
