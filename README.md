<img src="assets/icon.svg" width="64" height="64" alt="">

# Aldea de Papel

Prototipo de gestión de asentamientos, comercio y economía inspirado en Patrician III y Cultures 2.

Estado: prototipo jugable en navegador, con producción, necesidades,
población, comercio, construcción y viviendas autónomas en Valle Verde; socios
autosuficientes, relación comercial, hitos locales y guardado de partidas.

- [Diseño y plan de desarrollo](docs/diseno-y-plan.md)
- [Checklist hacia una demo jugable](docs/checklist-demo.md)

Con Node.js 22.12 o posterior, para jugar:

```sh
npm ci
npm run dev
```

Abre la dirección local que muestra Vite (normalmente `http://127.0.0.1:5173`).
La partida comienza pausada. Los cuatro escenarios comparten el objetivo local de
completar diez turnos seguidos con pan en **Valle Verde** y **al menos
12 habitantes**. La partida termina solo si Valle Verde se vacía; los pueblos
vecinos (Puerto Blanco y Pico Gris) actúan como socios externos de consulta y su
estado no determina la victoria ni la derrota. Cada escenario muestra sus
condiciones y una pista para intervenir:

- **Escasez agrícola**: recorrido guiado; sube la granja de 1 a 4 puestos,
  aplica trabajo y observa la recuperación.
- **Equilibrio**: Valle Verde abastecido para practicar la expansión local.
- **Crisis de hambre**: reservas escasas y panadería parada; recupera trabajo,
  alimento y población local antes de completar la racha.
- **Bloqueo comercial**: reservas y precios impiden el intercambio; ajusta la
  política comercial para volver a vender excedente de pan e importar sal y
  herramientas.

Selecciona pueblos para inspeccionarlos, avanza 1 o 5 turnos, activa o pausa
«Turnos automáticos», cambia la velocidad o reinicia. En «Trabajo y prioridades»
puedes editar puestos y prioridad de todos los edificios productivos de Valle
Verde; pulsa «Aplicar trabajo» para usarlos en el próximo turno. En la tabla
comercial ajustas objetivo, reserva, compra máxima, exportación y venta mínima
por bien con «Aplicar comercio». La reserva de pan se mide en turnos; las demás,
en unidades. Antes de vender se protege el mayor entre reserva y objetivo.
«Evolución reciente» muestra los últimos 12 turnos: habitantes, suministro de
pan, existencias, tesorería y cargas.

Puerto Blanco y Pico Gris producen su propio pan incluso sin rutas comerciales.
Ajustan puestos, prioridades y reservas, pausan excedentes y amplían alimento o
vivienda cuando reúnen bienestar, materiales, suelo y capacidad. Su inspector de
consulta muestra decisiones, motivos, costes y bloqueos; no puedes darles órdenes.

El comercio significativo y estable mejora la relación con cada socio. Las acciones
opcionales «Envío solidario» (6 panes, espera de 10 turnos) y «Acuerdo preferente»
(12 monedas transferidas al socio, duración y espera de 15 turnos) requieren
confirmar el coste en dos pasos dentro de la página. Los envíos viajan de verdad,
reservan espacio y pueden rechazarse si la ruta ya despachó carga ese turno.
Afinidad y crecimiento vecino ofrecen hasta un 10 % de descuento y hasta 4
unidades adicionales por sentido y turno; no son requisitos para ganar.

«Hitos de Valle Verde» muestra condiciones y progreso de suministro, barrio,
ciudad consolidada, cadena productiva ampliada y solvencia. Conserva el primer
turno en que se logra cada hito; un logro histórico no garantiza bienestar futuro.

«Guardar en navegador» conserva una partida local; «Cargar guardado» la restaura
con el reloj pausado, también después de recargar la página. Guardar es manual.
«Exportar JSON» descarga una partida de formato **v1** y deja el texto disponible
para copiar; puedes importar un archivo o pegar el JSON. Se conservan escenario,
turno, velocidad, políticas aplicadas, plano, talleres pausados, hitos, decisiones
vecinas, relación y cargas. Los datos inválidos se rechazan con un mensaje sin
alterar la partida vigente. Reiniciar permite volver a cargar el guardado previo.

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
Con el reloj pausado, «Demoler edificio» y un solar retiran el edificio sin
recuperar materiales. Las viviendas ocupadas, los edificios productivos base y
los almacenes cuya capacidad esté comprometida con stock o cargas en tránsito
se protegen; al pulsarlos aparece el motivo. Los edificios base se detienen
poniendo sus puestos a 0. Las distancias del plano todavía no afectan a la economía.

El objetivo admite **al menos 12 habitantes en Valle Verde** para poder seguir creciendo.
El [balance a 1.000 ticks y QA técnico](docs/qa-entrega-10.md) está registrado;
la prueba con una persona humana externa sigue pendiente.
La expansión económica sigue siendo experimental: producir más puede bajar
ingresos, llenar almacenes y bloquear la cadena alimentaria. El resumen de turno
avisa de hambre, producción bloqueada e importaciones sin dinero.
La versión actual avanza por turnos; el tiempo real con pausa queda como dirección
posterior. «Turnos automáticos» repite los ciclos actuales.

Para generar y probar el build de distribución:

```sh
npm run build
npm run preview
```

Vite genera `dist/` y lo sirve localmente (normalmente en
`http://127.0.0.1:4173`). [QA de decisiones y escenarios](docs/qa-decisiones.md)
conserva el recorrido histórico. El [QA de la entrega 10](docs/qa-entrega-10.md)
identifica mediante SHA-256 el build actual verificado en Chromium, incluidos
guardado, importación, teclado y pantallas de 320, 390 y 1440 px.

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
El escenario regional sostiene a los tres pueblos durante 1.000 ticks con comercio.
En la partida web ampliada a 16 habitantes, el pan sigue cubierto, pero con las
políticas ensayadas sal y herramientas bajan a aproximadamente un 92,7–92,9 %
de cobertura en los últimos 250 ticks. Las bonificaciones no garantizan solvencia.
Sin comercio, los excedentes también pueden llenar almacenes y bloquear recetas;
en Valle Verde, mantener 4 puestos en granja y panadería acaba provocando hambre
pese a su especialización agrícola. Reducir ambos a 2 tras construir la primera
vivienda y almacén sostiene 12 habitantes y pan al 100 % durante 1.000 ticks sin
rutas; sin sal o herramientas no continúa el crecimiento. El informe de QA
recoge las reservas, tesorerías, saturación e hitos y los límites de cada variante.

`advanceRegion` devuelve balances por pueblo, cotizaciones, entregas y motivos
de importación fallida. La web muestra el inspector, cargas e historial de la
partida, junto con los controles de trabajo, comercio y demolición.

La primera meta es observar varios asentamientos producir, consumir y comerciar, y entender cómo las necesidades afectan a su población.
