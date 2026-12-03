# QA de decisiones y escenarios

Entorno local: `http://127.0.0.1:4177/`, build de Vite servido con preview.
Chromium headless con Playwright, interacción real con botones, campos y teclado.
Los archivos servidos coinciden byte a byte con `dist/assets/`.
Identificadores inmutables del build verificado:

- JS `index-BnfQnJxW.js`, SHA-256
  `e6ae303b92f8757b08eaf458b389712ec85af17dd2d3c75b88e907d40f2682f6`.
- CSS `index-B4kH5xIX.css`, SHA-256
  `10e6cfba54cd40f48ba0d065a9043c208f501aadf0d5a5c5bd5d83a71abea748`.

Recorrido, todos los pasos **OK**:

1. Abrir «Escasez agrícola» y «Equilibrio»: inicio pausado, objetivo, fracaso y
   pista visibles. Avanzar y reiniciar; subir la granja a 4 en escasez y alcanzar
   «Objetivo conseguido» en ambos escenarios tras diez turnos; reiniciar la racha.
2. En «Crisis de hambre», avanzar diez turnos sin intervenir: quedan 33/36
   habitantes. Aplicar 4 puestos en granja y panadería, prioridades 5/4 y reserva
   de pan de 2 turnos; recuperar población y ganar. Otra partida sin intervención
   llega al fracaso; reiniciar devuelve el reloj pausado y los controles activos.
3. En «Bloqueo comercial», avanzar diez turnos: «Precio fuera del límite».
   En otra partida, bajar solo la venta mínima de pan a 0 y avanzar dos turnos:
   Puerto Blanco muestra «El vendedor conserva sus reservas». Reiniciar y aplicar
   objetivo de pan 36, reserva 2, exportación habilitada con venta mínima 0 y
   compras máximas de sal 50/herramientas 100; vuelven las cargas y se gana.
4. Construir un aserradero y dejar un borrador de granja con 7 puestos y prioridad
   8, más prioridad 9 en el aserradero sin aplicar. Reservar un solar, pausar el
   taller y construir otro aserradero: los borradores se conservan (incluida la
   prioridad pendiente del taller pausado). También mantiene valor y foco durante
   dos turnos automáticos. La pausa actualiza solo los puestos del taller afectado
   a 0 y al reanudar recupera su asignación previa.
5. A 390 px, desplazar la tabla comercial a la derecha, enfocar «Venta mín.» de
   pan y aplicar con Enter: foco conservado y `scrollLeft` de 460 px antes y después.
6. Pulsar una vivienda ocupada y la granja base en «Demoler edificio»: `#plot-error`
   (junto al plano, con `role="alert"` y dentro del viewport a 320 y 390 px)
   explica las plazas insuficientes y la protección del edificio base. Con reserva
   de pan de 10 turnos, tras cinco turnos el almacén contiene stock y cargas
   entrantes que impiden reducir su capacidad a 100 y muestra las tres cifras.
   Plano, inspector, formulario laboral, cargas, cuaderno, reloj y objetivo
   permanecen idénticos ante cada rechazo. Demoler un aserradero lo retira del
   plano, formulario y lista de talleres, sin devolución de materiales.
7. A 320 y 390 px, comprobar `document.documentElement.scrollWidth <= innerWidth`.
   Landmark `<main>`, etiquetas laborales en español, tablas enfocables y
   desplazables con teclado, paleta activable con Enter o Espacio y reserva de
   solares con Enter. El historial conserva doce turnos.

TypeScript, 84 pruebas, build y `git diff --check` correctos.
Sin errores JavaScript o de consola ni respuestas HTTP de estado 400 o superior.
El servidor preview se detuvo al terminar.

El balance de partidas largas y la prueba con una persona externa siguen
pendientes. Este recorrido no sustituye una auditoría de accesibilidad completa.
