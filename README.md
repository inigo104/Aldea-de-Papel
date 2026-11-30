<img src="assets/icon.svg" width="64" height="64" alt="">

# Aldea de Papel

Prototipo de gestión de asentamientos, comercio y economía inspirado en Patrician III y Cultures 2.

Estado: desarrollo iniciado. Núcleo local de producción y consumo por ticks;
todavía no hay interfaz ni demo jugable.

- [Diseño y plan de desarrollo](docs/diseno-y-plan.md)
- [Checklist hacia una demo jugable](docs/checklist-demo.md)

Con Node.js 22 o posterior:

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
La consola redondea a seis decimales; el estado mantiene su precisión numérica.

El escenario mantiene el pan durante 1.000 ticks: la granja repone lo consumido
por la panadería y la tala tiene cero puestos activos mientras no exista una
salida para su madera. Este escenario es experimental: la población permanece
fija y las reservas de sal y herramientas se agotan. La cobertura es la del
tick actual (ausente si
no hay demanda). Ventanas de necesidades, demografía, comercio, construcción
y controles del jugador pertenecen a las siguientes entregas de la checklist.

La primera meta es observar varios asentamientos producir, consumir y comerciar, y entender cómo las necesidades afectan a su población.
