<img src="assets/icon.svg" width="64" height="64" alt="">

# Aldea de Papel

Prototipo de gestión de asentamientos, comercio y economía inspirado en Patrician III y Cultures 2.

Estado: prototipo jugable en navegador, con producción, necesidades,
población, comercio, construcción y viviendas autónomas en Valle Verde.

- [Diseño y plan de desarrollo](docs/diseno-y-plan.md)
- [Checklist hacia una demo jugable](docs/checklist-demo.md)

Con Node.js 22.12 o posterior, para jugar:

```sh
npm ci
npm run dev
```

Abre la dirección local que muestra Vite (normalmente `http://127.0.0.1:5173`).
La partida comienza pausada en «Escasez agrícola». Avanza algunos turnos,
inspecciona Puerto Blanco y Valle Verde y prueba subir la granja de 2 a 4 puestos
con «Aplicar política». Después avanza y observa cómo se recuperan suministro y
población. El objetivo exige diez turnos seguidos con pan para los 36 habitantes;
recuperar solo el pan no basta si ya emigraron habitantes.

Puedes cambiar puestos y prioridades de granja/panadería y reserva de pan de
Valle Verde, seleccionar otros pueblos, jugar/pausar, avanzar 1 o 5 turnos,
cambiar velocidad o reiniciar el escenario. «Equilibrio» permite observar una
región abastecida desde el inicio. No hay guardado: recargar reinicia la partida.

En «Diseña Valle Verde», elige una acción y pulsa un solar de la cuadrícula.
Empieza por un aserradero: cuesta 0,5 herramientas y produce madera con hasta
dos trabajadores. Puedes colocar granjas, panaderías y almacenes, y reservar
o liberar solares residenciales sin coste. Las construcciones descuentan
materiales inmediatamente y funcionan a partir del siguiente turno.
Los talleres nuevos se pueden pausar para liberar trabajadores y frenar excedentes.

La aldea construye como máximo una vivienda por turno en el primer solar
reservado cuando le queda como mucho una plaza, las tres necesidades se han
cubierto en la ventana de cinco turnos anterior y dispone de 4 de madera y
0,2 herramientas. Cada casa añade cuatro plazas; los habitantes llegan después
mediante las reglas de crecimiento. La interfaz explica qué lo está frenando.
Las distancias del plano todavía no afectan a la economía y no hay demolición.

El objetivo admite **al menos 36 habitantes** para poder seguir creciendo.
La expansión económica sigue siendo experimental: producir más puede bajar
ingresos, llenar almacenes y bloquear la cadena alimentaria. El resumen de turno
avisa de hambre, producción bloqueada e importaciones sin dinero.
La versión actual avanza por turnos; el tiempo real con pausa queda como dirección
posterior. «Turnos automáticos» repite los ciclos actuales.

Para verificar el proyecto o ejecutar la simulación por consola:

```sh
npm ci
npm run check
npm test
npm run sim -- 10
```

`sim` ejecuta Valle Verde y muestra un informe JSON por tick: existencias,
producción, insumos, consumo, cobertura y paradas (`workers`: falta de mano de
obra; `inputs`: falta de insumos; `capacity`: almacén lleno). Cada trabajador
ejecuta una receta completa por tick; las prioridades ordenan asignación y
producción, con desempate por identificador. Se puede consumir lo producido
en el mismo tick. Los trabajadores asignados a un edificio parado no se reasignan.
El número opcional de ticks acepta de 1 a 10.000; por defecto, 10.
El motivo de parada muestra el último límite encontrado: insumos o capacidad
pueden coexistir con falta de trabajadores, cuyo número asignado también se informa.
Las cantidades se normalizan a nueve decimales antes de comparar; las coberturas
se consideran satisfechas desde `1 - 1e-9`. La consola conserva esa precisión.
Las existencias iniciales y la capacidad usan la misma base normalizada; las
cantidades y la capacidad admiten de 0 a 1.000.000 de unidades. La demanda y
los flujos brutos de recetas por bien y tick también se limitan a ese máximo
(calculados con los puestos y la población máxima entre habitantes y vivienda).
Las configuraciones fuera de rango se rechazan antes de simular.

El escenario mantiene el pan durante 1.000 ticks: la granja repone lo consumido
por la panadería y la tala tiene cero puestos activos mientras no exista una
salida para su madera. Las 12 plazas de vivienda impiden crecer inicialmente;
las reservas de sal se agotan en el tick 50 y las de herramientas en el 100.
Su ausencia frena el crecimiento, pero no causa emigración.

El informe separa cobertura del tick (`coverage`) y cobertura temporal
(`demography.coverage`): consumo acumulado dividido por demanda acumulada,
con historial acotado. Sin demanda, la cobertura se omite (no aplicable).
Tras la extinción, la cobertura temporal sigue mostrando las muestras anteriores
hasta que salen de la ventana; no provoca nuevas llegadas.
En `scenario.ts` se configuran vivienda y demografía: ventana de 5 ticks,
10 ticks favorables para crecer y 5 con hambre para emigrar. Las rachas empiezan
al completar la ventana y se reinician al perder la condición o cambiar población.
El crecimiento requiere pan, sal, herramientas y plaza libre. La población cero
es terminal; los cambios ocurren tras consumir y afectan al tick siguiente.

`demography.reason` explica el resultado: `warming-up` (ventana incompleta),
`needs` (necesidades sin cubrir), `housing` (sin plaza), `growing` (acumulando
crecimiento), `growth` (llegada), `hunger` (acumulando hambre), `emigration`
(salida) o `extinct` (población cero). El informe incluye plazas libres,
necesidades sin cubrir y población/rachas antes y después.

Para probar la región por consola:

```sh
npm run region -- 1000
npm run region -- 1000 --no-trade
```

El resumen muestra población, tesorería, compras, ventas y saldo comercial de los
últimos 250 ticks, cobertura acumulada de cada necesidad, existencias y cargas
pendientes. Valle Verde exporta pan, Puerto Blanco
sal y Pico Gris herramientas. Cada ruta admite 10 unidades por sentido y tick;
la entrega tarda un tick, reserva sitio al comprar y se paga solo al despachar.
El escenario experimental sostiene a los tres pueblos durante 1.000 ticks.
Sin comercio, los excedentes también pueden llenar almacenes y bloquear recetas;
en Valle Verde esto acaba provocando hambre pese a su especialización agrícola.

`advanceRegion` devuelve balances por pueblo, cotizaciones, entregas y motivos
de importación fallida. La web muestra el inspector, cargas e historial de la
partida; demolición y reglas comerciales avanzadas siguen en la checklist.

La primera meta es observar varios asentamientos producir, consumir y comerciar, y entender cómo las necesidades afectan a su población.
