# Aldea de Papel: diseño y plan inicial

Estado: diseño de referencia actualizado con el nuevo rumbo confirmado por el usuario.
Existe un prototipo jugable; las entregas 7–10 describen cambios pendientes, no capacidades ya implementadas;
el alcance y el avance se siguen en [la checklist de demo](checklist-demo.md).
Las cifras y reglas aún no implementadas siguen siendo propuestas.
Inspiración: Patrician III y Cultures 2; no pretende reproducir todos sus sistemas.

El diseño inicial y su validación se conservan como antecedentes: las notas de
evolución identifican las reglas sustituidas. La sección 11 recoge únicamente
la revisión original y no valida esta ampliación.

## 1. Requisitos y decisiones propuestas

Requisitos expresados por el usuario:

- Gestión de un asentamiento con población autónoma, sin órdenes individuales constantes.
- Producción, consumo y comercio útil entre poblaciones con capacidades distintas.
- Necesidades y vivienda que condicionan prosperidad y crecimiento.
- Estética de papel cuadriculado con dibujos o iconos esquemáticos.
- Primero una simulación observable con controles mínimos; después un prototipo interactivo.
- Explicar producción, escasez, intercambios y causas de los cambios demográficos.
- Combinar diseño directo de edificios productivos y solares residenciales con
  viviendas que surgen de forma autónoma cuando hay bienestar y materiales.
- Valle Verde es TU ciudad: sus necesidades, expansión e hitos definen la
  progresión y sus condiciones locales de derrota; no abastecer a un vecino
  nunca causa derrota ni bloquea una meta obligatoria.
- Puerto Blanco y Pico Gris sostienen su alimentación básica sin Valle Verde y
  deciden por sí mismos trabajo, reservas y expansión con lógica determinista observable.
- El crecimiento vecino es una bonificación: más excedentes de su especialidad,
  poder de compra o capacidad comercial; nunca una obligación de mantenerlo.
- No construir ni editar puestos o políticas en ciudades vecinas. Influir solo
  de forma indirecta y menor mediante comercio y amistad: gestos, envíos puntuales
  o acuerdos acotados, con coste real y efectos explicados.
- Mantener turnos con explicaciones por ahora, con tiempo real con pausa como
  dirección posterior. El núcleo discreto permite mantener las reglas económicas.
- Alcance asumible para una persona con ayuda de IA. La mayoría del desarrollo,
  QA y revisiones se delega en subagentes de Sol, con entregas pequeñas y verificables.
  Esta actualización concreta solo modifica documentación.

Antecedente del diseño inicial: estas cinco elecciones se presentaron como propuestas,
no como respuestas del usuario. La checklist registra después la adopción de web local,
TypeScript, población agregada y ticks discretos como punto de partida:

| Pregunta | Recomendación inicial | Motivo |
| --- | --- | --- |
| ¿Individuos o población agregada? | Un grupo agregado por asentamiento; fichas visuales más adelante. | Comprobar decisiones económicas antes de añadir agendas individuales. |
| ¿Qué espacio se simula? | Red regional de tres nodos; cuadrícula local en una fase posterior. | Separar comercio de logística local. |
| ¿Trueque o moneda? | Moneda común, una tesorería por asentamiento y precios acotados. | Hacer visibles el coste de importar y los ingresos por exportar. |
| ¿Qué modelo de tiempo? | Ticks discretos, con pausa, paso y velocidades. | Reproducir y comparar escenarios. Un tick no tiene aún equivalencia histórica. |
| ¿Qué plataforma? | Web local, TypeScript + Vite y SVG/HTML. | Facilitar inspección, ajustes y pruebas sin instalar un motor. |

La revisión original permitía discutir estas elecciones; no deben atribuirse retrospectivamente al usuario.
Si cambia alguna, se actualizan aquí sus consecuencias antes de implementar la fase afectada.

## 2. Concepto y bucle

El jugador administra Valle Verde: sostener su población y desarrollar su ciudad
es el objetivo principal. Decide infraestructura, reparto del trabajo y reglas
comerciales locales; la simulación ejecuta las tareas. Puerto Blanco y Pico Gris
son socios externos autosuficientes en subsistencia, con especialidades útiles
para la prosperidad y oportunidades adicionales cuando crecen.

Evolución respecto al prototipo: el objetivo regional de diez turnos abasteciendo
a al menos 36 habitantes y el fracaso al vaciarse cualquier pueblo son antecedentes
implementados. La entrega 7 los sustituirá por condiciones de Valle Verde: racha
de alimento local, población local sostenida y después hitos urbanos/económicos.
La derrota básica será la extinción de Valle Verde; cualquier condición adicional
debe ser local, explícita y comprobable. Un problema vecino solo modifica oportunidades.

1. Observar primero existencias, alimento, empleo, vivienda y tesorería de Valle Verde; después sus rutas y socios.
2. Identificar una causa: falta de trabajadores, insumos, capacidad comercial o compradores solventes.
3. Cambiar una prioridad o reserva local, construir en Valle Verde o elegir un intercambio o gesto amistoso con coste visible.
4. Avanzar el tiempo y comparar producción, consumo, entregas y avance hacia los hitos locales.

Ejemplo: priorizar la panadería aumenta el pan exportable, pero resta trabajo a la tala.
Una reserva de alimento demasiado baja permite financiar herramientas a costa del margen alimentario.
La interfaz debe explicar ambos efectos con cifras y motivos.

## 3. Sistemas mínimos y autonomía

| Sistema | Regla inicial propuesta | Relación principal |
| --- | --- | --- |
| Población | Contador agregado; capacidad laboral fija por habitante en el prototipo. | Consume y limita los puestos ocupados. Sin edades ni familias. |
| Trabajo | Prioridades de sector y desempate estable por identificador de edificio. | Asignación automática sin superar población ni puestos disponibles. |
| Necesidades | Pan para subsistencia; sal y herramientas para prosperidad. Vivienda como capacidad, no bien consumible. | Registrar cobertura efectivamente consumida, no solo stock instantáneo. |
| Producción | Recetas con insumos, puestos y rendimiento por bioma. | Solo produce si caben los resultados y existen insumos suficientes. |
| Almacén | Stock compartido por asentamiento y capacidad total finita. | Bloquea producción o nuevos despachos que excedan capacidad; las llegadas tienen espacio reservado. |
| Transporte | Al principio, interno instantáneo; entre pueblos, carga limitada y demora. | La mercancía en tránsito queda fuera del stock utilizable. |
| Comercio | Reglas persistentes con reservas, límites de precio y dinero disponible. | Redistribuye bienes y moneda; no crea ninguno. |
| Crecimiento | Inmigración/emigración abstractas con persistencia y límites. | Cambia consumo y fuerza laboral; exige capacidad real para sostenerlos. |

Control directo en Valle Verde: construir/demoler, controlar el reloj y configurar
su participación comercial. Por políticas locales: prioridades laborales, reservas,
objetivos de importación y precios límite. Ninguno de estos controles edita vecinos.
Autónomo: asignaciones, producción, consumo, viajes, transacciones y evolución de población.
Evolución: el prototipo inicial usaba políticas vecinas fijas y no necesitaba
planificador de construcción. El rumbo confirmado exige una IA acotada para cada
vecino, con las mismas restricciones de trabajo, materiales, dinero y capacidad:

- Al inicio del tick, decidir desde el estado cerrado anterior; aplicar ajustes
  de prioridades, puestos y reservas antes de cotizar y asignar trabajo.
- Priorizar la cadena alimentaria y su margen de seguridad; moderar excedentes
  cuando ocupen el almacén, sin reasignaciones oportunistas dentro del tick.
- Con prosperidad sostenida, evaluar una única ampliación por decisión: vivienda,
  producción o almacén, con costes reales, suelo finito y umbrales de espera.
- Antes de aumentar población, comprobar que la capacidad alimentaria local
  sostiene también la nueva demanda sin importaciones. Bloquear el crecimiento
  que comprometa la subsistencia.
- Usar desempates estables y registrar decisión, motivo, coste y bloqueo; mismos
  estado y órdenes producen la misma secuencia, sin rescates ni recursos gratuitos.

Los parámetros y la cadencia se fijarán en la entrega 8. No se necesita un
planificador general: unas reglas de prioridad y límites explícitos deben bastar.
El reparto laboral sigue prioridades sin anticipar insumos ni espacio: un puesto asignado puede quedar parado,
con el motivo visible; no hay reasignación oportunista dentro del tick.
El jugador gestiona únicamente Valle Verde; los inspectores vecinos son de consulta, incluidas sus decisiones autónomas.

Las fichas visuales futuras representan actividad agregada: no almacenan bienes ni determinan producción.
La primera cuadrícula sirve para colocar edificios; penalizaciones por distancia quedan fuera del mínimo observable.
La ampliación residencial implementada reserva solares sin coste; al inicio de
cada turno, la cobertura de la ventana anterior permite construir como máximo
una vivienda si queda una plaza o ninguna. Cuesta 4 de madera y 0,2 herramientas
y añade cuatro plazas, sin crear población. El jugador coloca aserraderos,
granjas, panaderías y almacenes con costes de materiales visibles. Las distancias
no modifican producción; los nuevos talleres pueden pausarse. La expansión y
sus efectos en precios, caja y saturación del almacén siguen pendientes de balance.
Así se evita presentar desplazamientos decorativos como una logística individual real.

## 4. Economía inicial

Se proponen seis bienes y dos recetas de transformación. Cantidades y duraciones se calibrarán, no son balance validado.

| Bien | Obtención | Uso |
| --- | --- | --- |
| Grano | Granja | Panadería |
| Pan | Grano → pan | Alimento indispensable |
| Madera | Tala | Construcción posterior y herrería |
| Hierro | Mina | Herrería |
| Herramientas | Hierro + madera → herramientas | Consumo lento de prosperidad; sin bonus productivo inicial |
| Sal | Salina | Consumo lento de prosperidad |

Una unidad de pan cubre una unidad configurable de demanda alimentaria.
Sal y herramientas no sustituyen alimento. Su ausencia frena prosperidad, sin causar hambre por sí sola.
No se añaden mantenimiento de edificios, combustible ni otras cadenas al primer experimento.
Edificios previstos: vivienda, almacén, granja, panadería, tala, mina, salina y herrería (ocho tipos regionales).
Las rutas son una capacidad del asentamiento; no requieren otro edificio en esta fase.

| Asentamiento | Grano | Madera | Sal | Hierro | Intercambio esperado |
| --- | --- | --- | --- | --- | --- |
| Valle Verde, llanura | Alto | Medio | Ausente | Ausente | Exporta pan; importa sal y herramientas. |
| Puerto Blanco, costa | Bajo, suficiente para subsistencia | Bajo | Alto | Ausente | Exporta sal; puede comprar pan adicional y herramientas para prosperar. |
| Pico Gris, montaña | Bajo, suficiente para subsistencia | Alto | Ausente | Alto | Exporta herramientas; puede comprar pan adicional y sal para prosperar. |

Cada pueblo dispone de panadería; Pico Gris concentra la herrería inicial.
La disponibilidad del recurso limita extracción; la manufactura requiere insumos, no una prohibición arbitraria por bioma.
Evolución: el diseño inicial proponía capacidad alimentaria reducida sin garantizar
que sostuviese la población inicial de costa y montaña. Esa dependencia se sustituye:
cada vecino debe producir y almacenar alimento suficiente para su población sin
comercio, con margen laboral y de capacidad verificable durante 1.000 ticks.
La menor eficiencia agrícola mantiene la especialización; comprar pan puede liberar
trabajo para exportaciones, pero dejar de comprarlo no debe provocar hambre.
Reservas iniciales no cuentan como prueba de autosuficiencia.
Todos empiezan con reservas y tesorería declaradas para cubrir la puesta en marcha de las rutas.
La región inicial tiene tres rutas bidireccionales, una por cada pareja de pueblos.
Los biomas bastan para validar especialización. Facciones, estratos, estaciones y eventos quedan para después.

## 5. Reglas económicas que evitan ambigüedades

Contrato económico de referencia, ampliado para las entregas pendientes:

- Una moneda regional y tesorerías agregadas. Sin salarios, mercado doméstico ni comerciante externo.
- La ruta es transporte compartido: un comprador paga al vendedor al despachar una entrega.
  El comprador es dueño de la carga en tránsito. La llegada no vuelve a cobrar.
- Reservar espacio en destino al despachar; esa capacidad no puede ocuparla otra entrega ni la producción local.
- Las recetas se validan y aplican como operaciones atómicas: stock total − insumos + resultados
  + espacio reservado ≤ capacidad. Los insumos deben estar disponibles antes de ejecutar la operación.
- En la fase interactiva se rechaza cualquier demolición que deje la capacidad por debajo del stock
  más el espacio reservado para cargas en tránsito; las reservas de entrega siguen garantizadas.
- Un único objetivo de stock por pueblo y bien sirve para cotizar y para importar. La reserva es independiente
  y solo protege existencias frente a exportaciones. La demanda pendiente de importación es
  max(0, objetivo − stock actual − cargas compradas en tránsito), evitando pedidos duplicados.
  Un pueblo no ofrece un bien mientras tenga demanda pendiente de importarlo.
  Al exportar se protege también el objetivo físico propio: el excedente vendible
  es stock − max(reserva, objetivo). Las cargas entrantes evitan pedidos duplicados,
  pero no autorizan revender existencias y recomprarlas automáticamente.
- Cantidad enviada limitada por excedente sobre reserva del vendedor, objetivo del comprador,
  dinero, capacidad de carga y espacio libre no reservado en destino.
- Reservas de alimento expresadas en ticks de consumo y recalculadas con la población actual.
  No se exporta alimento protegido; para otras materias también existen reservas configurables.
- Cada tick se calculan cotizaciones tras aplicar órdenes y antes de recibir cargas, producir o consumir.
  Precio = base × clamp(objetivo / max(stock, ε), mínimo, máximo), con objetivo positivo y ε positivo.
  Los límites son multiplicadores positivos configurables; los valores concretos quedan pendientes de calibración.
  Un precio alto expresa escasez, no poder adquisitivo.
- El precio de transacción es la cotización del vendedor, si cumple los límites de ambas partes.
  Se fija para toda esa carga al despachar. No hay arbitraje automático por diferencias de precio.
- Cada ruta permite como máximo un despacho por tick y por sentido, con capacidad total compartida entre
  los bienes de ese despacho y demora fija positiva. Ambos sentidos son independientes; no se simulan vehículos
  ocupados ni viajes de retorno. La capacidad es caudal, no tamaño de flota.
  Al competir por recursos se usa orden estable de rutas y bienes. En el mínimo no hay costes de viaje
  ni pérdidas. El orden y sus posibles sesgos se inspeccionarán.
- No se crean préstamos, subsistencia gratuita ni rescates automáticos para ocultar un bloqueo.
  Si falta liquidez, se registra y se permite reiniciar o ajustar el escenario de prueba.

La moneda total se conserva y las exportaciones deben financiar las importaciones a largo plazo.
Reservas iniciales solo amortiguan el arranque: comprobar también flujos comerciales netos y tesorerías por pueblo.
El valor de las ventas de sal de Puerto Blanco y de herramientas de Pico Gris debe cubrir sus importaciones
recurrentes de prosperidad o especialización. En el diseño original esto incluía
pan indispensable; ahora el pan importado es opcional y la subsistencia vecina
se sostiene localmente. La caja inicial no debe ocultar un déficit comercial persistente.
No se presupone que los precios acotados garanticen este cierre. Si no cabe dentro de sus límites,
se revisarán demanda, capacidades o grafo de intercambio antes de añadir crédito.
La economía es cerrada respecto a bienes comerciales y moneda; la inmigración representa un exterior abstracto.

Verificación de la entrega regional: comparar 1.000 ticks desde el mismo estado
con comercio activo e inactivo. Registrar cobertura efectiva de necesidades,
población y tesorerías por pueblo. Inspeccionar también compras y ventas del
tramo final: sobrevivir gracias a la caja inicial no demuestra equilibrio.
Los balances de existencias incluyen las cargas en tránsito; su salida y llegada
no son producción nueva. Desactivar nuevos intercambios no cancela las compras
ya despachadas ni devuelve su dinero.

### Relación y bonificaciones indirectas (entrega 9, pendiente)

Cada vecino tendrá un indicador de relación acotado y visible. El comercio
estable y efectivo, medido en una ventana y con aportación limitada, podrá
mejorarlo; cambiar políticas sin realizar intercambios no lo hará. No comerciar
no crea una deuda de atención ni un castigo de subsistencia.

Los gestos, favores/envíos puntuales o acuerdos preferentes deben mostrar antes
de confirmar el coste para Valle Verde, el beneficio, la duración y el plazo de
reutilización. No hay un botón gratuito de amistad ni bonificaciones infinitas
por repetir envíos pequeños. Los envíos descuentan bienes, respetan capacidad
y tránsito; los pagos transfieren moneda existente. La afinidad por sí sola no
crea bienes ni dinero ni sustituye las necesidades de la ciudad.

Crecimiento y afinidad pueden abrir excedentes de sal/herramientas, más demanda
solvente, mayor caudal comercial o condiciones preferentes limitadas. La entrega
9 elegirá un conjunto pequeño y fijará topes y contrapartidas antes de implementarlo;
no se acumulan todas las ventajas por defecto. Todo beneficio muestra causa y
magnitud, respeta tesorería/capacidad y mejora oportunidades para Valle Verde sin
convertirse en requisito de victoria. La decisión final del vecino sigue siendo suya.

## 6. Necesidades, crecimiento y límites

Mostrar por separado cobertura de pan, vivienda, sal y herramientas; un índice agregado nunca debe ocultar hambre.
Usar una ventana configurable de ticks para suavizar cobertura y evitar oscilaciones por entregas puntuales.
El crecimiento exige simultáneamente alimento cubierto, plaza libre y cobertura sostenida de bienes de prosperidad.
Un acumulador avanza mientras se cumplen esas condiciones; si dejan de cumplirse, se reinicia.
Al alcanzar el umbral, entra un habitante y se reinicia. No se acumulan llegadas detrás de un límite de vivienda.

El déficit alimentario sostenido activa un acumulador separado de emigración, reiniciado al recuperarse.
La falta de sal o herramientas por sí sola no expulsa habitantes.
Con población cero, el estado es terminal para ese asentamiento: no produce ni vuelve a crecer.
La cobertura sin demanda se muestra como «no aplicable», evitando dividir por cero.
Las entregas ya compradas se reciben y contabilizan, pero no se despachan nuevas operaciones con ese pueblo.
Las ventanas y umbrales se definirán en configuración durante la fase básica y se probarán con escenarios concretos.

Contrato de la segunda entrega local:

- La cobertura temporal divide el consumo real acumulado entre la demanda
  acumulada de cada bien; no promedia porcentajes de ticks con distinta población.
- El historial conserva como máximo una ventana. Se espera a tenerla completa
  antes de acumular crecimiento o hambre. Sin demanda, la cobertura no es aplicable.
- El escenario inicial propone una ventana de 5 ticks, 10 ticks de condiciones
  favorables para inmigrar y 5 ticks de hambre para emigrar. Son parámetros de
  prueba, no equivalencias históricas ni balance definitivo.
- La población cambia después del consumo; el nuevo habitante empieza a trabajar
  y consumir en el tick siguiente. Cada umbral cambia como máximo un habitante.
- La vivienda inicial se limita a 12 plazas. Mantener el escenario alimentario
  estable no implica que existan recursos para ampliar su población.
- El prototipo normaliza cantidades a nueve decimales y admite hasta 1.000.000
  de unidades por cantidad, capacidad, demanda y flujo bruto de recetas por
  bien/tick. Es un límite numérico de esta implementación local, no una regla
  histórica o un límite de población de diseño.

En la simulación observable inicial la vivienda y los puestos eran fijos: el crecimiento tenía un techo explícito.
En la fase interactiva, espacio y emplazamientos productivos finitos limitan ampliaciones; viviendas y edificios cuestan recursos.
Un almacén lleno limita stock, pero por sí solo no limita población. No se afirma lo contrario.

## 7. Observabilidad y contrato de simulación

Orden propuesto del tick: aplicar órdenes válidas → cotizar → recibir cargas → asignar trabajo
→ producir → consumir → evaluar población → despachar nuevas cargas → registrar balances.
Las cotizaciones se mantienen durante el tick; llegadas y producción se reflejan en las del siguiente.
El estado usado para cotizar incluye las órdenes válidas de ese tick.
Las entregas recién despachadas solo pueden llegar en ticks posteriores.
Toda modificación registra su causa y cantidad. Los desempates deben ser estables para repetir escenarios.

Cada inspector muestra:

- Stock inicial + producción + llegadas − insumos de recetas − consumo doméstico − salidas − construcción = stock final.
- Carga en tránsito, capacidad reservada y fecha de llegada.
- Tesorería inicial + ventas − compras = tesorería final.
- Trabajadores disponibles/asignados, producción posible/real y motivo de parada, incluido espacio reservado por cargas en tránsito.
- Cobertura de necesidades, plazas libres y condición que permite o bloquea crecimiento.
- Importaciones no realizadas y motivo: dinero, vendedor, reserva, precio, ruta o espacio.

El historial acotado conserva eventos importantes y series de población, balances y tesorería.
Poder explicar un cambio es requisito de aceptación, no un añadido de pulido.

La entrega 7 dará prioridad visual al plano, necesidades y metas de Valle Verde;
los vecinos aparecerán como socios externos inspeccionables. En la entrega 8 su
inspector añadirá decisión autónoma, motivo, cambio de puestos/reservas, siguiente
condición de expansión y coste o bloqueo. En la entrega 9 añadirá relación,
fuentes de variación y bonificaciones vigentes. Los balances incorporarán envíos
amistosos y costes de acuerdos explícitos, sin esconderlos en consumo o comercio.

## 8. Desarrollo por fases; cada fase puede ser una PR pequeña

El plan inicial siguiente se conserva como antecedente. La checklist registra
las entregas 1–6 y sus comprobaciones, incluida la prueba externa aún pendiente;
no deben reabrirse como si no existiera prototipo.

| Fase | Qué se construirá | Qué debe comprobarse antes de avanzar |
| --- | --- | --- |
| 0. Diseño, esta PR | Contrato, límites y plan. Ningún runtime ni dependencias. | Propuestas y requisitos distinguibles; decisiones abiertas visibles. |
| 1. Núcleo sin interfaz | Núcleo según el stack elegido (propuesta: TypeScript); estado serializable, recetas, trabajo, consumo, vivienda y demografía para un pueblo. Configuración y avance por tick. | Mismo estado/órdenes generan lo mismo; insumos y mano de obra limitan producción; hambre sostenida y vivienda afectan población como se especifica; stocks nunca negativos. |
| 2. Región económica | Tres pueblos fijos, precios, rutas con demora, reservas y tesorerías. Informes de balances. | En 1.000 ticks, moneda conservada, cargas no duplicadas y capacidad respetada; comparar comercio activo/inactivo desde el mismo estado; diagnosticar agotamiento de dinero y reservas. |
| 3. Simulación observable, primer objetivo | Web con nodos, inspector, historial y pausa/paso/velocidad; papel cuadriculado básico, trazos e iconos esquemáticos. Escenarios repetibles. | Observar producción, consumo, escasez, intercambios y población, y explicar sus causas sin consultar código. |
| 4. Prototipo interactivo | Cuadrícula, construcción, prioridades y reglas de comercio editables. Fichas visuales opcionales. | Resolver una escasez mediante políticas y construcción sin asignar individuos ni despachar cada viaje. |
| 5. Ajuste acotado | Dos o tres escenarios, parámetros y legibilidad. | Una persona externa explica un déficit y su posible solución; ajustar el alcance según el resultado, antes de añadir sistemas. |

En la fase 1, los escenarios de crecimiento y techo de vivienda declaran reservas iniciales suficientes
de sal y herramientas para toda la duración de la prueba; no se añade suministro gratuito al motor.

Escenarios mínimos: equilibrio con comercio, mismo inicio sin comercio, escasez alimentaria,
comprador sin dinero, almacén lleno y vivienda completa. No se exige que todos acaben prosperando.
Con comercio debe mejorar el acceso a bienes regionales sin vaciar sistemáticamente una tesorería;
si no ocurre, el experimento no valida todavía la economía aunque las rutas funcionen.
Las cifras de población y velocidad son resultados de balance, no promesas de rendimiento.

Plan vigente, en orden y dividido en slices que puedan revisarse por separado
(véanse criterios completos en [la checklist](checklist-demo.md)):

| Entrega | Slices propuestos | Criterio para avanzar |
| --- | --- | --- |
| 7. Tu ciudad | 7a metas y derrota locales en los cuatro escenarios; 7b jerarquía visual; 7c balance de expansión local. | Un vecino no determina victoria/derrota; recuperar Valle Verde y ampliar una cadena tiene resultados explicables. |
| 8. Autonomía vecina | 8a subsistencia sin comercio; 8b decisiones de trabajo/reservas y su inspector; 8c crecimiento y expansión propios acotados. | 1.000 ticks sin comercio y sin hambre vecina; decisiones reproducibles y crecimiento respaldado por capacidad y costes. |
| 9. Influencia indirecta | 9a relación por comercio estable; 9b una acción amistosa con coste; 9c bonificaciones acotadas por prosperidad/afinidad. | Coste y beneficio legibles, sin control directo ni obligación de cuidar vecinos; invariantes económicos conservados. |
| 10. Partidas largas | 10a hitos de Valle Verde; 10b guardado local y exportación/importación; 10c balance prolongado y prueba externa. | Continuidad determinista al cargar, recuperación ante partida inválida y una persona externa completa el bucle y explica sus decisiones. |

La mayoría del desarrollo, QA y revisiones se delegará en subagentes de Sol
(GPT 6.1 Sol con esfuerzo medio por defecto). Cada slice tendrá alcance, criterios
y evidencias propios, se integrará y verificará antes de pasar al siguiente;
no se convierte una entrega completa en una única PR grande. Las tareas
independientes pueden paralelizarse; las dependencias se resuelven en orden.

## 9. Riesgos y respuesta inicial

| Riesgo | Señal observable | Respuesta dentro del alcance |
| --- | --- | --- |
| Microgestión | Repetir asignaciones o viajes cada pocos ticks. | Políticas persistentes y asignación automática. |
| Bloqueo de arranque | Faltan herramientas para producir o construir lo necesario. | Edificios iniciales operativos, reservas de arranque y costes revisados; sin consumo obligatorio de herramientas para producir. |
| Insolvencia permanente | Un pueblo importa más de lo que vende durante toda la prueba. | Mostrar saldo neto y ajustar especialización/demanda; no introducir crédito antes del diagnóstico. |
| Crecimiento ilimitado | La población aumenta sin capacidad productiva adicional. | Vivienda fija al principio; después suelo y recursos finitos, además de cobertura sostenida. |
| Automatización sin decisiones | Todas las prioridades dan el mismo resultado. | Comparar políticas con mano de obra y capacidad comercial escasas; si no cambia el resultado, revisar restricciones. |
| Cuidar vecinos desplaza el juego local | La victoria exige pan o población de Puerto Blanco/Pico Gris. | Metas y derrota solo locales en entrega 7; subsistencia vecina sin comercio en entrega 8. |
| Autosuficiencia aparente | Sobreviven agotando reservas o reduciendo su población. | Medir cobertura y producción final en 1.000 ticks sin comercio, sin hambre ni emigración alimentaria. |
| Diplomacia como botón mágico | Gestos repetibles gratuitos o descuentos que crean riqueza sin límite. | Costes reales, topes, duración y espera explícitos; comprobar abuso de envíos mínimos y conservación. |
| Crecimiento vecino rompe el balance | Excedentes ilimitados, compra sin caja o expansión que causa hambre. | Capacidad alimentaria antes de crecer, suelo/costes finitos y bonificaciones limitadas; comparar partidas largas con y sin ellas. |
| IA opaca o sobredimensionada | No se puede explicar una decisión o requiere un planificador general. | Reglas deterministas acotadas e inspector con causas; verificar cada slice antes de ampliar. |
| Causalidad confusa | Caídas sin motivo visible o fichas que contradicen datos. | Balances y motivos desde el núcleo; representación visual subordinada al estado. |

## 10. Solución técnica propuesta

| Opción | Encaje en este alcance |
| --- | --- |
| TypeScript + Vite + HTML/SVG | Recomendada: paneles, tablas y cuadrícula sencillos; una sola base para simulación y web. |
| Godot 4 | Adecuado si prima un juego 2D de escritorio; añade trabajo de interfaz analítica e integración de pruebas para este primer objetivo. |
| Python con informes | Útil para explorar números; una segunda capa web o de juego duplica integración si después se necesita interacción. |

Separar `src/sim/` (estado, configuración, órdenes, tick y balances, sin DOM) de `src/view/`
(interfaz que lee estado y emite órdenes). El reloj visual no decide producción ni consumo.
No hacen falta React, un ECS, servidor, multijugador ni base de datos para validar la idea.
Añadir una biblioteca de UI solo si los paneles lo justifican; Canvas si SVG deja de ser suficiente.
Usar pruebas de invariantes y escenarios deterministas; aleatoriedad solo cuando aporte algo, con semilla explícita.
Validar capacidad, dinero, insumos y demografía antes de dedicar esfuerzo a animaciones.

## 11. Validación de esta propuesta

Revisión council de dos rondas, con excepción autorizada por el usuario:

- Ronda 1: Gemini 4 Neon falló por cuota; Claude Opus 5.5 revisó sin bloqueantes.
- Ronda 2: agentes nuevos de Claude Opus 5.5 y GPT 6.2 Sol, ambos sin bloqueantes.
- Incorporadas aclaraciones de logística, objetivos comerciales, liquidez, trabajo, capacidad,
  población cero y criterios de fase. Los ajustes menores finales se comprobaron localmente, sin una tercera ronda.
- Council permanece incompleto por ausencia de Gemini; no equivale a aprobación de los tres modelos.
- Comprobación documental: enlaces locales y diff sin errores de espacios. No procede QA de aplicación
  ni pruebas de simulación: aún no hay juego implementado ni balance validado.
