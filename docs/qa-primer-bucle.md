# QA del primer bucle jugable

Entorno local: `http://127.0.0.1:4173/`, servido con `npm run preview` tras
`npm run build`. Chromium headless, interacción real con botones y campos.
Base del cambio: `c28e94d`. Identificador inmutable del build comprobado:

- JS: `index-Cj6VbGp7.js`, SHA-256
  `cc9fbed3c155e96c1dc0689b64ad9efe0f4fbeed14e97c6e3ed926015adbd32c`.
- CSS: `index-C5Xd0Flh.css`, SHA-256
  `d54d43150f480db8d5bf2f01c9a7c8a0fbc1c9f5efbd35d126653c81c9d0a46d`.

## Recorrido comprobado

1. Abrir la partida: turno cero, pausa, granja con dos puestos y sin coberturas
   inventadas antes de medir. **OK**.
2. Avanzar ocho turnos, inspeccionar Puerto Blanco y observar pan insuficiente.
   Cambiar granja a cuatro puestos, aplicar y avanzar: se recuperan suministro,
   población y objetivo. **OK**.
3. La prueba automática del controlador comprueba exactamente los turnos 37,
   46 y 47: la última llegada no cuenta como consumo de ese mismo turno;
   victoria solo al completar el décimo consumo para los 36 habitantes. **OK**.
4. Reiniciar: turno cero y políticas originales. Cambiar a equilibrio, elegir
   velocidad 4 y jugar: los botones de paso quedan deshabilitados. Mantener un
   valor sin aplicar y el foco mientras avanza el reloj, pausar y volver a paso.
   **OK**.
5. Introducir trece puestos: validación nativa impide aplicar. Corregir y aplicar.
   Cambiar inspector de pueblo sin perder los controles de Valle Verde. **OK**.
6. Jugar con granja y panadería a cero hasta vaciar un pueblo: aparece fracaso,
   se detiene el avance y reiniciar permite volver a jugar. **OK**.
7. Pantallas de 390 y 320 píxeles, sin desbordamiento horizontal de la página;
   las tablas se desplazan dentro de su contenedor. Tab desde jugar alcanza
   el paso de un turno; el foco no desaparece durante el reloj. **OK**.
8. Ganar en equilibrio, poner granja y panadería a cero y seguir: el objetivo
   conseguido mantiene 10/10 y la racha actual aparece por separado a cero.
   No se muestra una barra vacía junto al logro completado. **OK**.
9. Desplazar horizontalmente la tabla de bienes a 320 píxeles y avanzar: se
   conserva su posición. El mínimo de pan protegido aparece junto a los controles.
   Tras perder, campos y aplicación de políticas quedan deshabilitados. **OK**.

Sin errores de ejecución del navegador ni respuestas HTTP fallidas en el recorrido.
Se corrigió el desbordamiento de la tabla de necesidades encontrado a 320 píxeles
y se repitió el recorrido sobre el build identificado arriba.
Los ajustes menores de la ronda final (ayuda, desplazamiento, bloqueo tras fracaso
y región de estado accesible) se verificaron de nuevo en ese mismo build.

No sustituye una prueba con una persona externa ni una auditoría de accesibilidad.
La construcción y el guardado aún no forman parte del prototipo.
