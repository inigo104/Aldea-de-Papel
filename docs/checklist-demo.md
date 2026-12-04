# Checklist hacia una demo jugable

La petición de empezar el desarrollo autoriza la primera entrega. Se adopta como
punto de partida la propuesta del diseño: web local, TypeScript, población
agregada y ticks discretos. Los números iniciales son parámetros experimentales.

## Objetivo de la demo

El jugador administra **su ciudad, Valle Verde**. Sus necesidades, población,
expansión e hitos urbanos/económicos definen el progreso y las condiciones de
derrota. Debe detectar una escasez, cambiar políticas locales y construir para
sostener y desarrollar su asentamiento. Pausa, reinicio y explicaciones permiten
comprobar las consecuencias sin consultar código.

Puerto Blanco y Pico Gris serán socios externos autosuficientes en alimentación,
con decisiones propias de trabajo, reservas y expansión. Que prosperen aportará
bonificaciones comerciales para Valle Verde, nunca una obligación de abastecerlos.
El jugador no construye allí ni edita sus puestos o políticas; solo influye de
forma menor e indirecta mediante comercio estable y acciones amistosas acotadas,
con costes reales y efectos claros.

Este rumbo está implementado en las entregas 7–10 del
[diseño y plan](diseno-y-plan.md), con [balance y QA técnico registrados](qa-entrega-10.md).
Las verificaciones de 1–6 se conservan como historial del prototipo regional.
La validación con una persona humana externa sigue pendiente; los límites de
balance observados no permiten garantizar estabilidad de cualquier expansión.

## Entregas pequeñas, en orden

1. **Base ejecutable y producción local** — sin dependencias anteriores.
   - [x] TypeScript, comandos de comprobación y pruebas reproducibles.
   - [x] Estado serializable, tick puro y escenario inicial de Valle Verde.
   - [x] Asignación por prioridades, puestos e insumos limitados.
   - [x] Recetas atómicas, capacidad finita y consumo de pan, sal y herramientas.
   - [x] Informe de balances y motivos de parada; ejecución por consola.
   - Verificación: determinismo, conservación contable, capacidad e insumos.
2. **Necesidades y población** — depende de 1.
   - [x] Fijar precisión numérica para consumos fraccionarios antes de comparar umbrales.
   - [x] Cobertura temporal de cada necesidad y vivienda visible por separado en informes.
   - [x] Crecimiento sostenido, techo de vivienda, hambre y emigración.
   - [x] Población cero terminal; configuración de ventanas y umbrales.
   - Verificación: crecimiento con reservas declaradas, hambre y vivienda llena.
3. **Región y comercio** — depende de 2.
   - [x] Puerto Blanco y Pico Gris con especializaciones y reservas iniciales.
   - [x] Precios, objetivos, reservas y tesorerías; tres rutas con demora.
   - [x] Cargas en tránsito y espacio reservado; pago único al despacho.
   - [x] Motivos de importación fallida y balances comerciales por pueblo.
   - Verificación: 1.000 ticks con moneda conservada, capacidad respetada y
     comparación desde el mismo inicio con/sin comercio; sin insolvencia sistemática.
4. **Simulación visible** — depende de 3.
   - [x] Web Vite con tarjetas regionales, inspector e historial acotado.
   - [x] Inspector: mostrar puestos frente a trabajadores junto al motivo de parada.
   - [x] Pausa, paso, velocidad y reinicio; escenarios repetibles.
   - [x] Primer bucle como jugador: cambiar prioridades y reserva de pan de Valle
     Verde y observar consecuencias. Se adelantan estos controles a petición del usuario.
     También se podrán ajustar los puestos de granja y panadería para intervenir
     en un escenario de escasez agrícola con objetivo de recuperación explícito.
   - [x] Estética de papel cuadriculado, controles con teclado y pantalla estrecha.
   - Verificación: explicar una escasez desde la interfaz, sin leer código.
5. **Decisiones del jugador** — depende de 4.
   - [x] Prioridades laborales, reservas y objetivos comerciales editables.
   - [x] Cuadrícula finita y construcción con costes y validación de espacio.
   - [x] Solares definidos por el jugador y viviendas autónomas condicionadas
     por bienestar, materiales y ocupación; crecimiento gradual de habitantes.
   - [x] Explicaciones por turno y pausa de talleres nuevos para frenar excedentes.
   - [x] Protección de capacidad comprometida al demoler almacenes.
   - Verificación: resolver una escasez mediante políticas y construcción sin
     asignar habitantes ni despachar viajes individuales.
6. **Demo y ajuste** — depende de 5.
   - [x] Escenario guiado con objetivo y condiciones visibles de éxito/fracaso.
   - [x] Dos escenarios adicionales: hambre y bloqueo comercial.
   - [x] Instrucciones de arranque y controles; build de distribución.
   - [ ] Una persona externa completa el bucle observar → decidir → comprobar.
   - Verificación: partida completa, reinicio y recuperación; documentar balance
     pendiente antes de declarar la demo terminada.

7. **Tu ciudad como protagonista** — depende de 6.
   - [x] 7a: sustituir objetivo regional y derrota por condiciones de Valle Verde
     en los cuatro escenarios; mostrar meta, racha, fracaso y pista locales.
   - [x] No consultar población ni cobertura vecinas para resolver una partida;
     no comerciar con ellas nunca es una condición de derrota.
   - [x] 7b: priorizar visualmente plano, necesidades y progreso de Valle Verde;
     mostrar vecinos como socios externos con inspector de consulta.
   - [x] 7c: ajustar expansión inicial de trabajo, alimento, vivienda y almacén
     para que haya una ampliación local viable con costes y límites visibles.
   - Verificación: recuperar escasez, ganar y perder por causas locales en los
     cuatro escenarios; variar el estado vecino no cambia el resultado local.
     QA de jerarquía visual, teclado y móvil; documentar balance de una expansión.
8. **Vecinos autosuficientes con lógica propia** — depende de 7.
   - [x] 8a: ajustar producción alimentaria, trabajo y capacidad de Puerto Blanco
     y Pico Gris para sobrevivir sin comercio; las reservas solo cubren el arranque.
   - [x] Comparar el mismo inicio con/sin comercio durante 1.000 ticks: cobertura
     alimentaria completa, sin hambre ni pérdida de población por falta de pan;
     medir flujo final para descartar supervivencia por agotamiento de reservas.
   - [x] 8b: IA determinista acotada para prioridades/puestos y reservas propias;
     proteger alimento y evitar que excedentes bloqueen su cadena alimentaria.
   - [x] Inspector de decisiones: motivo, ajustes, coste y bloqueo; sin controles
     directos del jugador sobre trabajo, construcción o políticas vecinas.
   - [x] 8c: crecimiento y ampliación autónomos cuando prosperan, con materiales,
     suelo y capacidad alimentaria para la población futura; límites de cadencia.
   - Verificación: repetición idéntica desde el mismo estado; 1.000 ticks sin
     comercio y con comercio, también después de una ampliación vecina; costes,
     capacidad, población y moneda conservan sus invariantes. Comprobar en QA
     una decisión explicada y una expansión bloqueada por una causa real.
9. **Relación, amistad e influencia indirecta** — depende de 8.
   - [x] 9a: indicador de relación por vecino, alimentado por comercio estable
     efectivo con ventana y aportación limitada; explicar cada variación.
   - [x] 9b: incorporar una acción amistosa acotada (gesto, envío/favor puntual
     o acuerdo preferente), con coste real, efecto, duración y espera visibles.
   - [x] Respetar inventarios, tesorerías, transporte y capacidad; impedir sumar
     relación ilimitada mediante repetición gratuita o envíos mínimos.
   - [x] 9c: elegir bonificaciones limitadas por crecimiento y afinidad: excedente
     de especialidad, demanda solvente, capacidad o condiciones comerciales;
     mostrar su causa y magnitud sin convertirlas en metas obligatorias.
   - [x] Mantener influencia menor e indirecta: sin órdenes de construcción,
     puestos o políticas al vecino; sin penalización de subsistencia por ignorarlo.
   - Verificación: comparar comerciar, no intervenir y realizar una acción;
     costes/efectos trazables, repetición limitada, invariantes conservados y
     ninguna bonificación necesaria para la victoria local. QA de confirmación
     del coste y lectura de relación/ventajas desde la interfaz.
10. **Profundidad y partidas largas en Valle Verde** — depende de 9.
    - [x] 10a: hitos urbanos/económicos locales (población sostenida, vivienda,
      cadenas ampliadas y solvencia), con condiciones y progreso explícitos.
    - [x] 10b: guardado local y exportación/importación de partida con versión
      de formato, validación y recuperación ante datos inválidos sin perder la
      partida vigente; conservar reloj, órdenes, decisiones vecinas y relación.
    - [x] Verificar continuidad: guardar/cargar y avanzar produce el mismo
      estado que una ejecución sin interrupción desde el mismo punto.
    - [x] 10c: balance prolongado de expansión local y bonificaciones vecinas
      con/sin comercio; revisar al menos 1.000 ticks por escenario y registrar
      población, reservas, caja, saturación e hitos, también en el tramo final.
    - [x] QA técnico en Chromium del build `dist/`: guardado, restauración,
      exportación/importación, reinicio, teclado y 320/390 px sin desbordamiento.
    - [ ] Una persona externa completa observar → decidir → comprobar en Valle
      Verde, explica una decisión vecina y reconoce que no tiene que rescatarla.
    - Verificación: QA de partida completa, guardado/restauración, exportación e
      importación, reinicio y recuperación; documentar evidencias y límites de
      balance antes de declarar terminada la demo. Completa la prueba externa
      pendiente de 6 sin marcar retrospectivamente verificaciones no realizadas.

Cada entrega se divide en slices pequeños y verificables (7a, 7b, etc.); cada
slice integra comportamiento y explicación, se revisa y verifica antes de avanzar.
La mayoría del desarrollo, QA y revisiones se delegará en subagentes de Sol
(GPT 6.1 Sol, esfuerzo medio por defecto), paralelizando solo tareas independientes.
Cada encargo debe indicar alcance, criterios de aceptación y evidencia esperada.
Las entregas 1–6 y sus verificaciones siguientes son el historial del prototipo;
las casillas de 8–10 se apoyan en la evidencia específica enlazada al final.
Las dos pruebas con una persona externa permanecen pendientes.

## Verificación de la primera entrega

- TypeScript y 11 pruebas pasan: determinismo, serialización, límites, insumos,
  recetas decimales y balances durante 1.000 ticks.
- El escenario inicial sostiene el pan durante 1.000 ticks sin atasco de almacén.
- Council: ronda 1 Claude; ronda 2 Sol y Claude sin bloqueantes. Gemini no pudo
  revisar por cuota agotada: el consejo está incompleto, no aprobado por tres modelos.
- El usuario autoriza continuar y fusionar con las revisiones disponibles;
  a partir de esta indicación se usarán exclusivamente agentes Sol.
- Corregidos el atasco del escenario y la comparación de insumos decimales;
  los restos del consumo fraccionario se abordarán antes de los umbrales demográficos.
- Todavía no hay QA de aplicación web: no existe interfaz en esta entrega.

## Verificación de la segunda entrega

- TypeScript y 31 pruebas pasan: ventanas ponderadas por demanda, rachas y
  reinicios, techo de vivienda, hambre, extinción y continuidad al serializar.
- Las reservas fraccionarias se agotan sin residuos: sal en tick 50 y
  herramientas en tick 100. El pan sigue cubierto durante 1.000 ticks.
- Regresiones cubiertas: capacidad con recetas redondeadas, historial con huecos,
  balances normalizados y cobertura histórica tras la extinción. Las cantidades,
  demandas y flujos brutos por bien se acotan a 1.000.000 para preservar precisión.
- Implementación y dos rondas de revisión realizadas exclusivamente con agentes
  Sol: uno en ronda 1 y tres nuevos en ronda 2, por instrucción del usuario.
  Corregidos los hallazgos de ambas rondas con pruebas de regresión; sin ronda 3.
- No procede QA web todavía: la validación es del núcleo y de sus informes CLI.

## Verificación de la tercera entrega

- TypeScript y 54 pruebas pasan, con invariantes contables y comparación desde
  el mismo inicio con y sin comercio durante 1.000 ticks.
- Con comercio se mantienen 12 habitantes y 100 monedas por pueblo; cada uno
  compra y vende por 3.000 monedas en los últimos 250 ticks, sin erosionar caja.
- Pagos al despachar, entregas únicas, reservas de capacidad, tránsito y objetivos
  comprobados; regresiones para intercambio circular, orden de cargas y caja decimal.
- Se protege el mayor de reserva y objetivo físico al exportar. Los bienes en
  tránsito descuentan pedidos, pero no permiten revender el objetivo propio.
- Dos rondas revisadas exclusivamente por Sol. Corregidos también los IDs de
  carga y los motivos de compra parcial de la ronda final, con regresiones.
  Sin ronda 3; interfaz interactiva a continuación.

## Verificación del primer bucle jugable

- Vite y TypeScript sin framework de interfaz; dos escenarios repetibles,
  controles de trabajo y reserva de pan de Valle Verde, inspector y cargas reales.
- 59 pruebas, comprobación TypeScript y build correctos. La victoria cuenta diez
  consumos completos para 36 habitantes al inicio y al cierre de cada turno.
- QA en Chromium local: escasez, recuperación, victoria, reloj, reinicio,
  validación, fracaso y teclado; pantalla de 320 y 390 píxeles sin desbordamiento.
- [Recorrido y build verificados](qa-primer-bucle.md). Dos rondas de revisión solo
  con Sol, la final sin bloqueantes; ajustes menores verificados de nuevo en QA.
- Es un bucle jugable inicial: construcción, objetivos comerciales editables,
  guardado y ajuste con una persona externa siguen pendientes.

## Ampliación de diseño y crecimiento autónomo

- Confirmado por el usuario: diseño de edificios productivos y solares en Valle
  Verde, viviendas autónomas, vecinos sin control directo y turnos con explicaciones.
  Tiempo real con pausa como dirección futura, sin alterar ahora el núcleo.
- Plano de 20 solares, costes de madera/herramientas, cuatro construcciones
  manuales, vivienda automática y pausa de talleres nuevos. Sin demolición.
- Objetivo actualizado a diez turnos abasteciendo a **al menos** 36 habitantes.
- 65 pruebas y build correctos. Revisión delegada sin bloqueantes.
- [QA de construcción y vivienda](qa-construccion.md): recorrido real en Chromium,
  teclado y anchuras de 320/390 px sin errores JS/HTTP ni desbordamiento de página.
- Balance de expansión pendiente: el exceso de producción puede bajar los ingresos
  y llenar el almacén; se explica en la interfaz. No se garantiza estabilidad de
  cualquier ampliación, ni se ha completado la demo o el ajuste con otra persona.

## Verificación de decisiones y escenarios

- Cuatro escenarios con objetivo, fracaso y pista visibles; políticas de trabajo
  y comercio completas, demolición protegida e historial de los últimos 12 turnos.
- [QA de decisiones y escenarios](qa-decisiones.md): build identificado por
  SHA-256, recorrido real en Chromium, recuperación hasta victoria, borradores,
  foco y scroll conservados, demoliciones rechazadas con motivo visible y
  anchuras de 320/390 px sin errores JS/HTTP ni desbordamiento de página.
- TypeScript, 84 pruebas, build y comprobación del diff correctos.
- Implementación, QA y dos rondas de revisión realizadas con agentes Sol 6.1
  (uno en ronda 1 y tres nuevos en ronda 2). Corregidos los hallazgos de ambas
  rondas (borradores de prioridad al pausar talleres, aviso `#plot-error` visible
  en viewport móvil, etiquetas laborales en español, `<main>`, recuperación de
  puestos al reanudar y regresión de determinismo de los 4 escenarios) y
  verificados de nuevo en Chromium y pruebas; sin ronda 3.
- Pendientes la prueba con una persona externa y el balance en partidas largas;
  la demo todavía no se declara terminada.

## Verificación de la séptima entrega (Tu ciudad como protagonista)

- Implementada por agente Sol 6.1 y revisada por un segundo agente Sol 6.1;
  corregidos los textos desfasados en `README.md` señalados en revisión.
- Victoria, derrota, racha, historial y escenarios dependen exclusivamente de
  Valle Verde (10 turnos con pan local y al menos 12 habitantes; derrota solo si
  Valle Verde llega a 0 habitantes). Verificado con pruebas que el hambre o
  extinción vecina no alteran el resultado local.
- Jerarquía visual centrada en Valle Verde, con Puerto Blanco y Pico Gris
  diferenciados como socios externos de consulta.
- Expansión local reproducible en Equilibrio: aserradero + solar residencial,
  vivienda autónoma en turno 6, pausa de aserradero y llegada a 16 habitantes en
  turno 45 con necesidades al 100 % hasta turno 60 y al menos 135,1 unidades
  libres de almacén (consumo parcial de herramientas observado a partir del
  turno 63; balance largo queda para la entrega 10).
- TypeScript, 89 pruebas y build en verde. QA interactivo en navegador (teclado
  y 320/390 px) se consolidará junto al cierre de las entregas siguientes.

## Verificación de la octava entrega (Autonomía vecina)

- [Balance y QA de entrega 10](qa-entrega-10.md): 20 ramas de 1.000 ticks desde
  los cuatro escenarios, con/sin rutas y con expansión local. Ambos socios
  cubren pan en todos los ticks, sin hambre ni emigración alimentaria.
- Sin rutas, cada socio produce y consume 3.000 panes en los últimos 250 ticks;
  mantiene 12 habitantes. Con comercio alcanza 20 habitantes y cuatro proyectos,
  pagando por socio 16 madera + 0,8 herramientas con cadencia mínima de 50 ticks.
- Inspector probado en Chromium: ajuste, motivo, coste y expansión frenada por
  bienestar insuficiente, sin controles vecinales. Determinismo, invariantes y
  supervivencia durante 1.000 ticks posteriores a una ampliación cubiertos por
  las pruebas ejecutadas. Sin comercio no se cubren todos los bienes de prosperidad.

## Verificación de la novena entrega (Relación e influencia)

- [Evidencia de relación, acciones y bonificaciones](qa-entrega-10.md): comparación
  entre no intervenir, comerciar y ampliar con acciones; ventajas finales de
  hasta 10 % de descuento y +4 unidades por sentido y turno, conservando 300 monedas.
- Chromium: confirmar/cancelar en dos pasos, costes de 6 panes y 12 monedas,
  transporte real, espera y rechazo por ruta ocupada sin pérdida de recursos;
  cero diálogos nativos. Sin órdenes de trabajo o construcción sobre el socio.
- Las pruebas verifican ventana de comercio significativo, repetición limitada,
  microcomercio, capacidad y descuentos. La variante local sin rutas con trabajo
  2/2 mantiene 12 habitantes y pan al 100 % hasta 1.000 sin acciones ni ventajas.

## Verificación de la décima entrega (Partidas largas)

- [Cifras, método, SHA-256 y recorrido en Chromium](qa-entrega-10.md).
  TypeScript, 135 pruebas y build correctos; cero errores JS/consola/HTTP y
  anchuras 320, 390 y 1440 px sin desbordamiento horizontal de página.
- Hitos locales: suministro 10, solvencia 15, barrio 25 y ciudad 45 en las ramas
  ampliadas con comercio. Cadena ampliada requiere dos talleres: queda pendiente
  en esa matriz y su condición está verificada por las pruebas.
- Guardado manual de navegador persiste tras recarga; reiniciar/cargar y avanzar
  cinco turnos da estado idéntico al continuo, salvo nota del cuaderno. Exportación
  v1 descargada e importación válida por texto/archivo; JSON inválido conserva partida.
  Tras las revisiones finales de Sol 6.1 se endureció `persistence.ts` y `main.ts`
  (IDs de producción, 300 monedas, recetas canónicas, mínimos de hitos y racha
  con historial truncado), verificados con 136/136 pruebas y build en verde.
- Balance largo ejecutado en los cuatro escenarios: ampliación con comercio
  mantiene 16 habitantes y pan al 100 %, pero sal/herramientas bajan a 92,7–92,9 %
  en los últimos 250 ticks y la caja local termina cerca de 5–7 monedas. Sin rutas,
  mantener 4/4 puestos satura almacén y causa derrota; reducir a 2/2 evita hambre,
  mantiene 12 habitantes y frena el crecimiento al agotar bienes de prosperidad.
- 10c queda verificado en balance y QA técnico, con esos límites documentados.
  **La prueba de una persona humana externa de las entregas 6 y 10 sigue pendiente**;
  la demo no se declara terminada por el QA de agentes.
