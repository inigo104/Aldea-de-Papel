# QA de entrega 10: partidas largas y persistencia

Balance y recorrido en Chromium verificados el 4 de diciembre de 2026 sobre `5580703c2c691020614dbed84cc0de0ef41ca3a5`,
con endurecimiento posterior de validación de guardado (`10b`) verificado mediante pruebas y build (véase sección final).
[README](../README.md) · [Checklist](checklist-demo.md).

El QA técnico está realizado. **La prueba con una persona humana externa sigue
pendiente**, tanto en entrega 6 como en entrega 10. Los límites de balance
siguientes impiden presentar cualquier expansión como estable indefinidamente.

## Método del balance

Se ejecutó un script puntual con `npx tsx -e` sobre `Game`, sin crear scripts en
el repositorio: **20 ramas de 1.000 ticks**, cinco por cada escenario `scarcity`,
`balance`, `hunger` y `blockade`. Se aplican antes del primer turno las decisiones
recomendadas: granja/panadería 4 puestos, prioridades 5/4, reserva de pan 2,
objetivo de pan 36, exportación habilitada con venta mínima 0, compras máximas de
sal 50 y herramientas 100. No se inyectan bienes ni monedas.

1. Comercio: rutas iniciales, sin construcción ni acciones amistosas.
2. Sin rutas: mismo inicio y políticas, con `state.routes = []`.
3. Expansión + comercio + amistad: aserradero en solar 1 y reserva residencial
   en solar 2 en turno 0; vivienda automática al avanzar al 6. Al cerrar el 6,
   almacén adicional en solar 3 y pausa del aserradero. El almacén consume
   8 madera y 0,4 herramientas y deja capacidad 300; se incluye para medir
   explícitamente una expansión con almacenamiento, sin afirmar que sea necesaria
   para toda partida. En turno 0, envío de 6 panes a Puerto Blanco y acuerdo de
   12 monedas con Pico Gris; en turno 10, acuerdo de 12 monedas con Puerto Blanco.
   No se repiten acciones después. En Hambre no hay pan para dos envíos iniciales.
4. Expansión sin rutas: misma construcción y pausa, sin acciones amistosas.
5. Expansión sin rutas, trabajo 2/2: igual que 4, reduciendo granja y panadería a
   2 puestos cada una al cerrar el turno 6; control adicional para comprobar
   subsistencia local sin comercio ni bonificaciones y sin excedente de pan nuevo.

En cada tick se comprueba moneda en unidades de 10⁻⁹ mediante enteros (`BigInt`):
**300.000.000.000 unidades = 300 monedas exactas**, incluidos los acuerdos.
También se comprueba stock más cargas reservadas dentro de capacidad.
Cobertura final = consumo acumulado / demanda acumulada de los **ticks 751–1.000**;
la demanda usa la población anterior al consumo, no la posterior al crecimiento.

Cuando `Game` declara derrota local, su reloj deja de avanzar. Para medir también
los vecinos hasta 1.000 se continúa únicamente la simulación regional con
`advanceRegion`, manteniendo anotado el tick de derrota y congelados los hitos de
la partida. Estas ramas **no equivalen a 1.000 turnos jugables sin derrota**.
Tras extinción, demanda 0 se informa como `n/a`, nunca como cobertura del 100 %.

## Población y tesorerías al tick 1.000

E/B/L agrupa Escasez agrícola, Equilibrio y Bloqueo comercial: tras las decisiones
indicadas sus resultados coinciden exactamente. H es Crisis de hambre, medida
por separado. Cada fila representa tres ejecuciones para E/B/L y una para H.
El orden de población y caja es **Valle Verde / Puerto Blanco / Pico Gris**.

| Escenarios | Rama | Población | Tesorerías exactas (monedas) | Derrota local |
| --- | --- | --- | --- | --- |
| E/B/L | Comercio | 12 / 20 / 20 | 200.342659408 / 49.812292195 / 49.845048397 | ninguna |
| E/B/L | Sin rutas | 0 / 12 / 12 | 100 / 100 / 100 | 100 |
| E/B/L | Expansión + comercio + amistad | 16 / 20 / 20 | 6.545454544 / 49.353599596 / 244.10094586 | ninguna |
| E/B/L | Expansión sin rutas | 0 / 12 / 12 | 100 / 100 / 100 | 125 |
| E/B/L | Expansión sin rutas, trabajo 2/2 | 12 / 12 / 12 | 100 / 100 / 100 | ninguna |
| H | Comercio | 12 / 20 / 20 | 200.36148233 / 49.807597213 / 49.830920457 | ninguna |
| H | Sin rutas | 0 / 12 / 12 | 100 / 100 / 100 | 105 |
| H | Expansión + comercio + amistad | 16 / 20 / 20 | 5.142857151 / 52.486069432 / 242.371073417 | ninguna |
| H | Expansión sin rutas | 0 / 12 / 12 | 100 / 100 / 100 | 130 |
| H | Expansión sin rutas, trabajo 2/2 | 12 / 12 / 12 | 100 / 100 / 100 | ninguna |

## Reservas, almacén y cobertura final de Valle Verde

Stock y ocupación son físicos al cierre del tick 1.000. El máximo incluye cargas
entrantes reservadas y recorre toda la rama; la capacidad añadida se paga en el
turno 6. La cobertura se expresa como **pan / sal / herramientas (%)**.

| Escenarios | Rama | Stock: grano / pan / madera / hierro / sal / herramientas | Stock / capacidad | Máximo comprometido | Cobertura final |
| --- | --- | --- | --- | --- | --- |
| E/B/L | Comercio | 26 / 68 / 1 / 1 / 2.16 / 1.08 | 99.24/200 | 180.6 | 100.000 / 100.000 / 100.000 |
| E/B/L | Sin rutas | 198 / 0 / 1 / 1 / 0 / 0 | 200/200 | 200 | n/a / n/a / n/a |
| E/B/L | Expansión + comercio + amistad | 12 / 44 / 1 / 1 / 0.228571429 / 0.114285714 | 58.342857143/300 | 71.6 | 100.000 / 92.684 / 92.882 |
| E/B/L | Expansión sin rutas | 298 / 0 / 1 / 1 / 0 / 0 | 300/300 | 300 | n/a / n/a / n/a |
| E/B/L | Expansión sin rutas, trabajo 2/2 | 12 / 108 / 1 / 1 / 0 / 0 | 122/300 | 125.94 | 100.000 / 0.000 / 0.000 |
| H | Comercio | 10 / 68 / 1 / 1 / 2.16 / 1.08 | 83.24/200 | 178.6 | 100.000 / 100.000 / 100.000 |
| H | Sin rutas | 198 / 0 / 1 / 1 / 0 / 0 | 200/200 | 200 | n/a / n/a / n/a |
| H | Expansión + comercio + amistad | 2 / 36 / 1 / 1 / 0.228571428 / 0 | 40.228571428/300 | 60.6 | 100.000 / 92.684 / 92.789 |
| H | Expansión sin rutas | 298 / 0 / 1 / 1 / 0 / 0 | 300/300 | 300 | n/a / n/a / n/a |
| H | Expansión sin rutas, trabajo 2/2 | 2 / 78 / 1 / 1 / 0 / 0 | 82/300 | 85.94 | 100.000 / 0.000 / 0.000 |

Límites observados:

- Sin rutas y manteniendo 4/4 puestos, la acumulación acaba en almacén lleno
  y hambre: derrota en el turno 100 (105 en Hambre). Con vivienda y almacén,
  ampliar solo retrasa la derrota al 125 (130 en Hambre). Quedan 198 o 298 de
  grano y 0 pan. Cada rama registra 60 turnos con cobertura de pan incompleta;
  el registro de hitos mantiene el éxito previo, no borra el fracaso posterior.
- En esas expansiones sin rutas, las herramientas dejan de cubrirse en turno 11;
  sin construir, en turno 21. No se llega a 14 habitantes. La variante 2/2 sí
  mantiene 12 habitantes, 3.000 panes producidos y consumidos en los últimos 250
  turnos, cero hambre y cero bloqueos por capacidad. Sal y herramientas agotadas
  frenan prosperidad y crecimiento, pero no causan emigración.
- Con expansión, comercio y amistad, las cuatro ramas mantienen 16 habitantes
  y pan al 100 % en todos los turnos, pero **no mantienen todas las necesidades**.
  Primera cobertura incompleta de herramientas: turno 655 en E/B/L y 621 en H.
  En el tramo final, sal 92,684 % y herramientas 92,882 % (92,789 % en H).
  Las reservas finales de herramientas son 0,114285714 y 0 respectivamente.
  La caja de Valle Verde acaba en 6,545454544 o 5,142857151 monedas, frente a
  unas 200 sin expansión. Las bonificaciones activas no garantizan solvencia;
  este ensayo combina expansión y amistad y no atribuye causalidad a una acción
  individual. Saldo comercial local del tramo final: +6,545454542 en E/B/L y
  −2,241758238 en H; la caja final aislada no prueba estabilidad a más largo plazo.
- Valle Verde sin expansión y con comercio conserva todas las necesidades al
  100 %. Se observaron cinco turnos con algún bloqueo de capacidad al principio
  (ninguno en los últimos 250); no hubo hambre. Las ampliaciones con comercio
  tuvieron cero bloqueos por capacidad, también en el tramo final.

## Vecinos: subsistencia, decisiones y crecimiento

En las 20 ramas, **cero turnos de hambre o emigración alimentaria vecina** y pan
al 100 % en todos los ticks. Sin rutas, cada vecino produce y consume exactamente
**3.000 panes** en los últimos 250 ticks: no sobrevive agotando pan acumulado.
Puerto Blanco conserva sal pero agota herramientas; Pico Gris conserva herramientas
pero agota sal. Autosuficiencia alimentaria no significa cubrir todas las necesidades.

Las ramas sin rutas comparten los resultados vecinos de la fila «Sin rutas»,
independientemente de las construcciones o de la regulación laboral de Valle Verde.
Mismo orden de stock que en la tabla anterior; capacidad vecina siempre 200.

| Escenarios | Rama | Socio | Stock final: grano / pan / madera / hierro / sal / herramientas | Stock / capacidad | Cobertura final: pan / sal / herramientas (%) | Pan propio / demanda final |
| --- | --- | --- | --- | --- | --- | --- |
| E/B/L | Comercio | Puerto Blanco | 7 / 32 / 5 / 1 / 9.68 / 1 | 55.68/200 | 100.000 / 100.000 / 100.000 | 3498/5000 |
| E/B/L | Comercio | Pico Gris | 7 / 32 / 19.84 / 3.76 / 2 / 4.74 | 69.34/200 | 100.000 / 100.000 / 100.000 | 3498/5000 |
| E/B/L | Sin rutas | Puerto Blanco | 4 / 24 / 1 / 1 / 9.6 / 0 | 39.6/200 | 100.000 / 100.000 / 0.000 | 3000/3000 |
| E/B/L | Sin rutas | Pico Gris | 4 / 24 / 20.2 / 4.12 / 0 / 4.8 | 57.12/200 | 100.000 / 0.000 / 100.000 | 3000/3000 |
| E/B/L | Expansión + comercio + amistad | Puerto Blanco | 7 / 42 / 5 / 1 / 9.389898926 / 1 | 65.389898926/200 | 100.000 / 100.000 / 100.000 | 4041/5000 |
| E/B/L | Expansión + comercio + amistad | Pico Gris | 7 / 32 / 20.2 / 3.88 / 2 / 4.489988635 | 69.569988635/200 | 100.000 / 100.000 / 100.000 | 3972/5000 |
| H | Comercio | Puerto Blanco | 7 / 32 / 5 / 1 / 9.68 / 1 | 55.68/200 | 100.000 / 100.000 / 100.000 | 3498/5000 |
| H | Comercio | Pico Gris | 7 / 32 / 19.84 / 3.76 / 2 / 4.74 | 69.34/200 | 100.000 / 100.000 / 100.000 | 3498/5000 |
| H | Sin rutas | Puerto Blanco | 4 / 12 / 1 / 1 / 9.6 / 0 | 27.6/200 | 100.000 / 100.000 / 0.000 | 3000/3000 |
| H | Sin rutas | Pico Gris | 4 / 12 / 20.2 / 4.12 / 0 / 4.8 | 45.12/200 | 100.000 / 0.000 / 100.000 | 3000/3000 |
| H | Expansión + comercio + amistad | Puerto Blanco | 7 / 32 / 5 / 1 / 8.376400518 / 1 | 54.376400518/200 | 100.000 / 100.000 / 100.000 | 4023/5000 |
| H | Expansión + comercio + amistad | Pico Gris | 7 / 32 / 20.2 / 3.88 / 2 / 4.712554267 | 69.792554267/200 | 100.000 / 100.000 / 100.000 | 3972/5000 |

Con comercio, ambos vecinos alcanzan 20 habitantes y cuatro proyectos por socio,
cada uno con coste real de 4 madera + 0,2 herramientas (total 16 madera +
0,8 herramientas), sin violar suelo, cadencia de 50 ticks ni capacidad alimentaria.
Sin acciones, Pico Gris amplía alimento/vivienda en 13/63/113/163; Puerto Blanco en
37/87/137/187. Con amistad, son 14/64/114/164 y 39/89/139/189 respectivamente,
en los cuatro escenarios. Sin rutas no se produce expansión desde estas reservas.
No se observa ningún bloqueo vecino por capacidad en estas ramas.

Al cerrar el tick 1.000 con comercio, los dos socios ofrecen hasta 10 % de
descuento y +4 unidades por sentido y tick (+2 de afinidad y +2 de crecimiento).
En la rama ampliada hay bonificaciones en 976/1.000 ticks para Puerto Blanco y
1.000/1.000 para Pico Gris. Sin rutas ni acciones no hay bonificaciones.
No se crearon mercancías ni dinero para otorgarlas.

Las 135 pruebas ejecutadas incluyen determinismo de decisiones por serialización,
subsistencia con/sin comercio, crecimiento con costes, suelo y cadencia, y más de
1.000 ticks después de una ampliación vecina preparada. Incluyen además límites a
microcomercio, repetición de envíos, afinidad y descuentos. Esas pruebas preparadas
se distinguen de las cifras anteriores, obtenidas desde las partidas web normales.

## Hitos locales

En todas las ramas se registra «Suministro asegurado» en turno 10 y «Solvencia
comercial» en turno 15. Con expansión y comercio también «Barrio en marcha» en
25 y «Ciudad consolidada» en 45. La falta de herramientas posterior no revoca
el logro histórico. Sin rutas las expansiones no alcanzan barrio ni ciudad.
«Cadena productiva ampliada» queda pendiente en esta matriz: el aserradero es un
solo taller nuevo y el almacén no cuenta como segundo taller. Su condición de dos
talleres y capacidad libre está verificada por pruebas, sin atribuir un logro ficticio.

## Build y QA real en navegador

`npm run build` correcto. Vite preview sirvió **exclusivamente `dist/`** en
`http://127.0.0.1:4183/`. Los bytes de las respuestas HTML/JS/CSS se compararon
con los archivos locales, además de calcular sus SHA-256:

- HTML `dist/index.html`:
  `af2ebc4cf5f4804e6baa99dde100a80861c1ea046cef9d5b9dea8fc5fded6c68`.
- JS `dist/assets/index-BCHEACFE.js`:
  `d664e413d2a9a5d7ea605968942b652634bbd7f8ef2f4540f6d3b1bf6d4c8853`.
- CSS `dist/assets/index-DH60aGZN.css`:
  `bb35513e0a815b96f93b39e1c1cbafba6fdec77a1f32019965d0b224e9e3eb35`.

No hay Chromium en `PATH` ni Playwright instalado como dependencia del proyecto.
Sí existen Playwright en `/tmp/aldea-de-papel-qa/node_modules/playwright/` y
Chromium en la caché del usuario. El preview compartido de T3 falló dos veces por
AppArmor («This host blocks the sandbox T3's browser runs in»); se usó Playwright
directamente con **Chromium headless 159.0.8154.6**, en contexto aislado y local.
No se modificó configuración del sistema ni dependencias del repositorio.

Recorrido con botones, formularios, descarga, selección de archivo y teclado,
todos los pasos **OK**:

1. Inicio pausado en Valle Verde, sus necesidades y cinco hitos como progreso
   local; Puerto Blanco y Pico Gris diferenciados como socios externos.
2. Tras avanzar un turno, inspector de Puerto Blanco con ajuste laboral, motivo,
   materiales gastados y bloqueo de expansión real por bienestar insuficiente.
   No hay campos para editar puestos o políticas del vecino.
3. Confirmación amistosa en dos pasos dentro del DOM: la primera apertura y
   cancelar conservan exactamente el estado. Confirmar envío en turno 0 descuenta
   6 panes, crea carga y activa espera; el foco pasa al botón de confirmación.
   Un envío tras el despacho comercial del turno 1 se rechaza con «Falta capacidad
   de ruta», sin descontar recursos. Acuerdo con Pico Gris transfiere exactamente
   12 monedas, conserva 300 regionales y explica las bonificaciones y duración.
   **Cero diálogos `window.confirm`** o de otro tipo.
4. Aserradero, reserva residencial con Enter/Espacio, vivienda autónoma al 6,
   pausa y almacén; avanzar hasta 46 registra 16 habitantes e hitos en 10/25/45.
5. Guardar en navegador en 46, avanzar a 51, reiniciar, cargar pausado en 46 y
   repetir los cinco turnos: snapshot idéntico al avance ininterrumpido, salvo
   la nota informativa de carga del cuaderno. Incluye plano, políticas, talleres
   pausados, hitos, informe, autonomía, relación y cargas. Recargar la página y
   cargar conserva también el guardado local de 46.
6. Exportar descarga JSON v1, idéntico al texto copiable. Importar ese texto y
   el archivo restauran la partida de 51. JSON malformado, versión 2 y estructura
   de pueblos inválida muestran error y conservan la partida; también archivo
   malformado. Las pruebas comprueban además rechazo sin cambiar reloj en marcha.
7. Los cuatro escenarios consiguen el objetivo después de aplicar trabajo y
   comercio recomendados y avanzar diez turnos mediante controles de la interfaz.
8. Confirmación y cancelación enfocables, botones con Enter/Espacio y tablas
   enfocables con flechas. Comprobación de anchuras con la partida ampliada,
   inspector vecino y confirmación de coste desplegados:

   | Viewport CSS | `documentElement.scrollWidth` | `body.scrollWidth` | Resultado |
   | --- | --- | --- | --- |
   | 320 × 900 | 320 | 320 | Sin desbordamiento horizontal de página |
   | 390 × 900 | 390 | 390 | Sin desbordamiento horizontal de página |
   | 1440 × 900 | 1440 | 1440 | Sin desbordamiento horizontal de página |

**Cero errores de consola JavaScript, cero `pageerror`, cero respuestas HTTP ≥400**
en el recorrido. Contexto y navegador cerrados, servidor temporal detenido al
terminar. Este QA no sustituye una auditoría de accesibilidad completa ni la
validación con una persona externa.

### Endurecimiento posterior de validación 10b (revisión Sol 6.1)

Tras la revisión de Sol 6.1 sobre `10b`, se añadieron validaciones estrictas en
`src/view/persistence.ts` y `Object.hasOwn` en `buildingName` (`src/view/main.ts`):
rechazo de IDs de producción inválidos (como `"constructor"`), conservación
exacta de las 300 monedas regionales, recetas/precios/rutas canónicas, mínimos
temporales de hitos (`neighborhood` ≥ 24, `city` ≥ 44) y coherencia de `streak`
con el historial (admitiendo el límite truncado de 12 turnos), cubiertos por
regresiones en `src/view/game.test.ts`. `npm run check`, **136/136 pruebas** y
`npm run build` pasan en verde:

- `dist/index.html`: `17438d2db8c217b8261df887d9bceaf3805624fb95fbf5acc0e564a50cda0c2a`
- `dist/assets/index-C084mGyc.js`: `90704a05d7d3ea77230badb6dc71d716ef3007dd31823bbb6ad55bd9e4a9f123`
- `dist/assets/index-DH60aGZN.css`: `bb35513e0a815b96f93b39e1c1cbafba6fdec77a1f32019965d0b224e9e3eb35`

## Reproducción del balance

Desde la raíz, este script usa únicamente las API de simulación y produce JSON
con las reservas, coberturas, caja, bloqueos, proyectos e hitos de cada rama.
Los scripts y resultados auxiliares de la ejecución original quedaron fuera del
repositorio. El `npx tsx -e` siguiente no escribe archivos en él:

```sh
npx tsx -e '
import {Game, type Scenario} from "./src/view/game.ts";
import {goods} from "./src/sim/engine.ts";
import {getRelationBonuses, advanceRegion} from "./src/sim/region.ts";
import assert from "node:assert/strict";
const results=[];
for(const scenario of ["scarcity","balance","hunger","blockade"] as Scenario[]) for(const mode of ["trade","none","expand-trade-friends","expand-none","expand-none-regulated"]){
 const g=new Game(scenario), trade=!mode.includes("none"), expand=mode.startsWith("expand"), friends=mode.endsWith("friends");
 g.apply({...g.controls(),farmJobs:4,bakeryJobs:4,farmPriority:5,bakeryPriority:4,reserve:2});
 const p=g.tradePolicies(); p.goods.bread={...p.goods.bread,target:36,minSell:0,allowExport:true}; p.goods.salt.maxBuy=50;p.goods.tools.maxBuy=100;g.applyTradePolicies(p);
 if(!trade)g.state.routes=[];
 if(expand){g.place(0,"woodcutter");g.place(1,"residential");}
 if(friends){g.friendlyAction("port","gift");g.friendlyAction("peak","agreement");}
 const stats=Object.fromEntries(g.state.towns.map(t=>[t.id,{minPop:12,hunger:0,shortBread:0,capacityStops:0,lastCapacityStops:0,maxUsed:0,minFree:1e6,consumed:{bread:0,salt:0,tools:0},demand:{bread:0,salt:0,tools:0},producedBread:0,sales:0,purchases:0,bonusTicks:0,projects:[]}])) as any;
 const events:any[]=[];let firstToolShort:any=null;let defeatTick:any=null;
 for(let tick=1;tick<=1000;tick++){
  if(friends&&tick===11){g.friendlyAction("port","agreement");}
  if(!g.failed){g.step();if(g.failed)defeatTick=tick;}else{const next=advanceRegion(g.state);g.state=next.state;g.report=next.report;}assert.equal(g.state.tick,tick);
  assert.equal(g.state.towns.reduce((a,t)=>a+BigInt(Math.round(t.cash*1e9)),0n),300000000000n);
  if(expand&&tick===6){g.place(2,"warehouse");g.toggleProduction("woodcutter@0");events.push({tick,warehouse:true,paused:true});if(mode.endsWith("regulated"))g.apply({...g.controls(),farmJobs:2,bakeryJobs:2});}
  for(const t of g.state.towns){const s=stats[t.id],r=g.report!.towns[t.id]!,v=t.village;
   const used=goods.reduce((a,k)=>a+v.stock[k],0)+g.state.cargo.filter(c=>c.to===t.id).reduce((a,c)=>a+goods.reduce((a,k)=>a+c.stock[k],0),0);
   assert(used<=v.capacity+1e-8);s.maxUsed=Math.max(s.maxUsed,used);s.minFree=Math.min(s.minFree,v.capacity-used);s.minPop=Math.min(s.minPop,v.population);
   if((r.local.coverage.bread??1)<1-1e-9)s.shortBread++;if(["hunger","emigration"].includes(r.local.demography.reason))s.hunger++;
   if(r.local.production.some(p=>p.stopped==="capacity")){s.capacityStops++;if(tick>750)s.lastCapacityStops++;}
   for(const a of r.autonomy?.actions??[])if(a.cost)s.projects.push({tick,kind:a.kind,cost:a.cost});
   if(t.id==="valley"&&firstToolShort===null&&(r.local.coverage.tools??1)<1-1e-9)firstToolShort=tick;
   if(t.id!=="valley"&&getRelationBonuses(g.state,t.id).descriptions.length)s.bonusTicks++;
   if(tick>750){for(const k of ["bread","salt","tools"] as const){s.consumed[k]+=r.local.consumed[k];s.demand[k]+=r.local.demography.before.population*(v.demandPerPerson[k]??0);}s.producedBread+=r.local.produced.bread;s.sales+=r.cash.sales;s.purchases+=r.cash.purchases;}
  }
 }
 results.push({scenario,mode,tick:g.state.tick,won:g.won,milestones:g.milestones,firstToolShort,defeatTick,events,towns:g.state.towns.map(t=>({id:t.id,pop:t.village.population,housing:t.village.housing,stock:t.village.stock,cash:t.cash,capacity:t.village.capacity,used:goods.reduce((a,k)=>a+t.village.stock[k],0),expansions:t.autonomy?.expansions,relation:t.relation?.score,bonuses:t.id!=="valley"?getRelationBonuses(g.state,t.id):null,...stats[t.id]}))});
}
console.log(JSON.stringify(results,null,2));
'
```
