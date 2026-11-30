# QA de construcción y vivienda autónoma

Entorno local: `http://127.0.0.1:4175/`, build de Vite servido con preview.
Chromium headless, interacción real con botones, campos y teclado.
Identificadores inmutables del build verificado:

- JS `index-CfGEHvaL.js`, SHA-256
  `77c7ee27c8f0d092c4a43e4fc0f22804dc85d8e3b7b9eeb4e57ea8ad0b5ac457`.
- CSS `index-BQBCeItm.css`, SHA-256
  `9a8e8b7b306586f754df9ba774d582a45721881f8945889f2244f653f9cba6f7`.

Recorrido, todos los pasos **OK**:

1. Abrir escasez, leer ayuda, subir granja de 2 a 4, aplicar y avanzar cinco
   turnos. El resumen explica producción y suministro de los tres pueblos.
2. Reiniciar en equilibrio. Intentar una granja sin madera: error visible,
   ningún edificio añadido. Reservar un solar sin consumir materiales.
3. Avanzar cinco turnos: vivienda pendiente por falta de madera. Construir un
   aserradero y avanzar tres turnos: aparece una casa en el solar reservado,
   se registran costes y la población sigue en 12 con 16 plazas.
4. Pausar y reanudar el aserradero: puestos 0/2, foco conservado y controles
   disponibles. La prueba de controlador verifica que pausar detiene su producción.
5. Activar turnos automáticos: plano y talleres quedan bloqueados hasta pausar.
6. Comprobar anchuras de 390 y 320 px: sin desbordamiento horizontal de página.
7. Reiniciar: tres viviendas iniciales y ningún taller añadido. Reservar un
   solar con Enter y retirar la reserva; no se demuelen edificios.

Sin errores de ejecución ni respuestas HTTP fallidas. Las 65 pruebas del núcleo
y controlador cubren además costes, rechazos sin mutación, bienestar, inmigración
gradual, objetivo por encima de 36 y conservación de moneda durante la expansión.

El balance económico de partidas largas sigue pendiente: la expansión sin ajuste
puede acumular excedentes, vaciar caja y provocar hambre. La interfaz avisa de
bloqueos, falta de dinero y pueblos sin alimento. Este QA no sustituye una prueba
con una persona externa ni una auditoría de accesibilidad.
