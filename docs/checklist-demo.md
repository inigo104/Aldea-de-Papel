# Checklist hacia una demo jugable

La petición de empezar el desarrollo autoriza la primera entrega. Se adopta como
punto de partida la propuesta del diseño: web local, TypeScript, población
agregada y ticks discretos. Los números iniciales son parámetros experimentales.

## Objetivo de la demo

El jugador administra Valle Verde en una región de tres pueblos. Debe detectar
una escasez, cambiar prioridades o reservas y construir para recuperar alimento
y sostener población. Una partida se puede pausar y reiniciar, y la interfaz
explica las consecuencias sin consultar código. Una simulación por consola
es un avance técnico, pero todavía no cumple este objetivo.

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

Cada entrega se revisa y verifica antes de avanzar. Comercio, interfaz y
construcción se mantienen en entregas posteriores a la base local.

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
