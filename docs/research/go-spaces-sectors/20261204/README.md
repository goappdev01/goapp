# GO Espacios — documento maestro sectorial

**PC1 · 4 de diciembre de 2026 · estudio para validación, no autorización de programación.**

Referencia de código auditada: `origin/desarrollo` en `f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`. Se examinan separadamente las PR abiertas y los avances de GO Espacios y GO VISUAL. El estudio se publica en una rama documental independiente; no incorpora código funcional de esas ramas, ni integra, despliega, ejecuta SQL, consulta bases de datos o cambia Metros.

## 1. Conclusión propuesta

**GO Espacios debe ser una capa visual de contexto y coordinación sobre los motores comunes de GO, no nueve aplicaciones ni otro ERP.** Su unidad operativa será la necesidad localizada: un elemento, actuación, documento, elección o expediente dentro de un espacio y una versión identificados. Desde ahí se consulta, se pide una acción GO y se conserva la evidencia de lo realmente confirmado.

La prioridad propuesta es **promotoras: inspección → actuación interempresarial → comprobación → entrega → posventa**, comenzando por planos 2D y representaciones sencillas. No conviene condicionar ese valor a reconstrucción fotográfica perfecta. Comercialización y personalización son líneas conectadas, pero necesitan sus propios controles de disponibilidad, autorización económica y versión contractual.

Las conclusiones de diseño son **propuestas propias**, pendientes de validación del propietario, Nelson y profesionales. La investigación documental no sustituye entrevistas de campo ni revisión jurídica de cada territorio. No se afirma que exista demanda cuantificada, ahorro medido, interoperabilidad BIM o aceptación comercial demostrada.

## 2. Cómo leer y validar el expediente

| Parte | Contenido | Finalidad de validación |
|---|---|---|
| [02 · Promotoras](02-promotoras.md) | Negocio, agentes, fases, personalización, entrega, posventa y fuentes | Confirmar lógica con una promotora, constructora y técnicos |
| [03 · Sectores](03-sectores.md) | Investigación comparada de los otros sectores, productos actuales y fuentes | Evitar decisiones exclusivas de promoción residencial |
| [04 · Motores y Nelson](04-motores-y-dependencias.md) | Código, contratos, SHAs, PR y clasificación A/B/C/D | Validación técnica y estructural antes de desarrollar |
| [05 · Entradas y botones](05-entradas-y-botones.md) | Cuadrícula sectorial y catálogo funcional de las 81 entradas propuestas | Acordar nombres, propósito y alcance de cada acceso |
| [06 · Arquitectura y permisos](06-arquitectura-permisos.md) | Entidades, contratos conceptuales, estados, matriz de roles y compartición | Revisar seguridad, aislamiento, versiones y autoridad |
| [07 · Demo y plan](07-demo-fases-comercial.md) | Residencial Horizonte, seis recorridos conectados, oportunidades, riesgos, fases y decisiones | Aprobar el primer incremento y sus condiciones de aceptación |
| [08 · Fuentes y verificación](08-fuentes-y-validacion.md) | Índice de fuentes públicas y comprobaciones documentales | Comprobar trazabilidad, alcance y límites |

**Etiquetas de evidencia:** H = hecho contrastado con fuente identificada; O = obligación normativa con ámbito; P = práctica descrita/documentada que puede variar entre empresas; G = propuesta de GO, no hecho probado. Los flujos y botones de los anexos 05–07 son G salvo cita expresa. Un producto del mercado demuestra una capacidad de ese producto, no su eficacia en todas las empresas ni una capacidad ya disponible en GO.

El inventario de código utiliza **integrado en desarrollo**, **parcial**, **rama/PR no integrada** y **solo propuesto**. Un test técnico no acredita implantación empresarial, prueba física, entrega de mensajes o una operación económica real.

## 3. Decisiones de arquitectura recomendadas

1. Identidad empresarial y personal única; cada relación con una promoción es una participación con función, ámbito, vigencia y permisos propios. Una constructora que también promueve no se duplica como empresa.
2. Espacios físicos y procesos distintos: una vivienda no es una reserva; una habitación no es una tarea; un defecto no es un siniestro ni una decisión sobre garantías.
3. Un nodo espacial puede tener planos, modelos, fotos, documentación y actuaciones. Sus representaciones son versiones, no nuevas copias del inmueble.
4. Cada actuación reutiliza GO para solicitar, coordinar y seguir la ejecución, y los servicios comunes para citas, calendario y avisos. El puente de PR79 prepara el compositor; no confirma por sí solo ejecución externa. Ampliar una autoridad ausente una sola vez; no crear un motor por sector.
5. Tres colores operativos de incidencia. Separar dictamen técnico, admisibilidad de reclamación, responsabilidad contractual y aprobación económica de esos colores.
6. Contabilidad, contratos, firma, certificación y pagos no nacen de cambiar un estado visual. La aceptación exige actor facultado, alcance, evidencia y registro de la decisión.
7. Los derechos se comprueban en servidor por organización, ámbito y objeto, también al descargar, compartir o actuar desde un enlace. ADMIN global no es el rol del jefe de obra o del comprador.
8. Reutilizar GO VISUAL para acabados; una selección guardada no es un pedido. La oferta, revisión técnica, presupuesto y contratación son hitos diferentes.
9. Trabajar desde documentación disponible: importar/ver un PDF no interpreta su escala ni convierte CAD/IFC en geometría navegable.
10. Plantillas sectoriales publicadas y versionadas; la empresa conserva su configuración. Actualizar una plantilla no renombra silenciosamente evidencias, permisos, reservas o entregas históricas.
11. Acceso del comprador y acceso de la promotora se separan al entregar; no hay una transferencia íntegra automática de la base empresarial.
12. La programación funcional permanece detenida hasta validar este estudio y el filtro de Nelson.

## 4. Entrada general: tres intenciones distintas

La entrada inicial propuesta mantiene nueve áreas: **Promotoras; Constructoras; Inmobiliarias; Aseguradoras; Hoteles y alojamientos; Comunidades de propietarios; Empresas; Particulares; Otros sectores**. No son nueve límites de un enum permanente ni nueve repositorios.

- **Crear/configurar:** seleccionar sector propone una plantilla y ayuda a configurar una entidad GO existente o una nueva con sus controles habituales. La selección no concede permisos ni habilita contratación.
- **Entrar en una empresa ya configurada:** abrir directamente su espacio de trabajo guardado cuando el usuario tiene una sola opción o una selección previa válida. Con varias, mostrar las autorizadas; no exigir reclasificarla en cada visita.
- **Ver una demostración:** acceso diferenciado y rotulado como ficticio, aislado de empresas reales y sin reservas, mensajes a terceros o compras efectivas.

La cuadrícula de «Busca tu empresa» ya existe; se reutilizaría su presentación y adaptación, no su permiso comercial como autorización de acceso técnico. Buscador inferior para sectores, subsectores y empresas visibles; los resultados no revelan entidades privadas. Iconos semánticos y color no sustituirán el texto. Las denominaciones largas irán completas en varias líneas; alturas de fila determinadas por el contenido, áreas de pulsación accesibles y controles flotantes en su lateral configurado. No se deforman los círculos de GO ni se usan órbitas para listas extensas de expedientes.

**Oportunidades adicionales a estudiar dentro de Otros:** gestores de activos y alquiler, retail multisede, logística/almacenes, residencias, centros educativos, talleres industriales y gestores de instalaciones. Sanidad y residencias exigen un estudio adicional de datos sensibles antes de extender accesos; no introducir historiales clínicos. No abrir nueve nuevas líneas de desarrollo por enumerarlas.

## 5. Qué debe aportar frente a herramientas actuales

La propuesta diferencial no es reconstruir un gestor documental, CRM, GMAO y BIM completos a la vez. Es que el mismo punto o elemento conecte al cliente con el responsable, la actuación autorizada, la evidencia y, cuando proceda, el producto o servicio que ya resuelve GO.

En fase piloto deben medirse: tiempo hasta asignación, actuaciones sin responsable/fecha, respuesta y resolución por tipología, reaperturas, citas fallidas, documentos pendientes de entrega y duplicados evitados. Establecer primero una línea base; no anunciar porcentajes de ahorro sin medición. La comparación de soluciones existentes del anexo 03 identifica mecanismos y límites públicos, sin copiar interfaces ni asumir licencias/API accesibles.

En BIM, buildingSMART documenta BCF como intercambio de cuestiones vinculadas a vistas y elementos IFC. Su manual de entrega recomienda coherencia de origen, niveles, entidades y clasificación. **G:** esos identificadores y vistas son buenas referencias de interoperabilidad futura; no acreditan que GO importe IFC, BCF o IDS hoy. [BCF](https://www.buildingsmart.es/bim/openbim/bcf/), [Manual IFC](https://www.buildingsmart.es/recursos/manual-de-entrega-de-ifc-edificaci%C3%B3n/).

## 6. Situaciones que la arquitectura tiene que resolver

| Situación | Respuesta funcional propuesta | Control imprescindible |
|---|---|---|
| Dos constructoras en promociones distintas | Misma identidad, participaciones y ámbitos diferentes | No heredar acceso por ser contacto |
| Dos inmobiliarias comercializan una vivienda | Misma unidad/inventario, interesados privados por canal | Reserva exclusiva validada atómicamente, sin compromiso jurídico automático |
| Un acabado ya no puede cambiarse | Mostrar restricción y posibilidad de consulta excepcional | Corte por avance y aprobación técnica; no una fecha fija global |
| Profesional marca terminado | Solicitud de comprobación, no incidencia verde ni certificación | Revisor autorizado diferente cuando lo exija el proceso |
| Comprador rechaza reparación | Mantener desacuerdo, evidencias y posible reapertura | No falsificar aceptación ni borrar intento anterior |
| Riesgo urgente | Canal de emergencia/protocolo de la empresa y escalado humano | GO no garantiza atención de emergencias ni sustituye comunicaciones obligatorias |
| Falta respuesta | Aviso por vencimiento de respuesta cuando exista solicitud y plazo acreditados | Abrir WhatsApp no prueba entrega; no inventar SLA |
| Nueva versión del plano/modelo | Versionar y revisar correspondencias | Mantener la versión original de las incidencias sin remapear por proximidad |
| Se entrega la vivienda | Paquete autorizado y nuevos derechos del propietario | Separar costes, márgenes, terceros e información posterior privada |
| Se revoca acceso | Comprobar autorización al actuar/descargar y caducar enlaces | No se puede recuperar una copia descargada; registrar ese límite |

## 7. Marco jurídico y territorial

El estudio prioriza España, con comprobación del texto consolidado y particularidades documentadas en los anexos. No contiene un motor jurídico ejecutable. Antes de implantar se debe fijar país, comunidad autónoma, municipio, tipo de obra, uso, régimen y fechas aplicables. Ni «entrega» ni «garantía» pueden ser un único contador global para todas las entidades.

No se automatiza atribución de responsabilidades, vigencia/cobertura de un seguro, resolución de controversias, indemnización, firma, cobro o modificación contractual. Una propuesta de GO IA debe citar sus documentos y quedar sujeta a revisión humana. Los avisos operativos no se presentan como notificaciones fehacientes ni preservan por sí mismos una acción judicial.

La AEPD destaca la minimización y la accesibilidad mínima por defecto desde el diseño. **G:** por ello la configuración de GO se propone privada, con compartición deliberada, finalidad, caducidad y alcance visibles. La base jurídica y los papeles de responsable/encargado deberán analizarse por tratamiento; no basta con una aceptación general de la aplicación. [AEPD: protección por defecto](https://www.aepd.es/derechos-y-deberes/cumple-tus-deberes/medidas-de-cumplimiento/proteccion-de-datos-por-defecto).

## 8. Filtro de Nelson y puerta de validación

- **A — reutilización disponible:** interfaces/motores demostrados en la base indicada, dentro de sus permisos y límites actuales.
- **B — ampliación transversal sin esquema:** transformaciones, adaptadores y componentes que no crean nuevas autoridades persistentes. Se deben validar igualmente permisos y compatibilidad.
- **C — estructura/autoridad persistente:** relaciones multiempresa, concesiones de acceso, decisiones, exclusividad de reservas y versiones jurídicas que no existen en el modelo actual. Requieren diseño revisado y futuras migraciones versionadas si se aprueban.
- **D — decisiones comerciales, jurídicas o profesionales:** precio, obligaciones, aceptación, régimen documental, responsabilidades y alcance comercial. No se resuelven cambiando JSON.

Las categorías pueden acumularse: una cuadrícula es B, pero compartir desde ella una vivienda con una agencia suele requerir C+D. El anexo 04 identifica alternativas revisadas antes de proponer C; el 06 explica los contratos conceptuales. Ninguna ampliación estructural se ejecuta en esta fase.

## 9. Cobertura de los 18 resultados solicitados

| Nº | Resultado solicitado | Localización |
|---|---|---|
| 1 | Investigación contrastada de cada sector | 02 y 03, fuentes al lado de cada conclusión |
| 2 | Propuesta definitiva de entradas sectoriales | 05; propuesta sometida a validación |
| 3 | Nombres y funciones de botones | 05; 81 fichas con propósito y relaciones |
| 4 | Flujos empresariales completos | 02, 03 y recorridos de 07 |
| 5 | Relaciones entre participantes | 02 y 06 |
| 6 | Ciclo completo de una promoción | 02 y 07 |
| 7 | Matriz de perfiles y permisos | 06, con pruebas negativas |
| 8 | Inventario de motores reutilizables | 04, con SHAs, código y PR |
| 9 | Necesidades transversales nuevas | 04 y contratos de 06 |
| 10 | Dependencias entre funcionalidades | 04 y plan condicionado de 07 |
| 11 | Necesidades estructurales para Nelson | 04, desglose C01–C12 y alternativas |
| 12 | Diseño funcional de la demo | 07, seis recorridos y mismos registros |
| 13 | Oportunidades comerciales por sector | 03 y 07, sin tarifas ni activaciones |
| 14 | Riesgos técnicos, jurídicos y operativos | 02, 06 y registro de riesgos de 07 |
| 15 | Fases de implementación | 07, condiciones de entrada y salida |
| 16 | Reparto propuesto entre agentes | 07; sin reasignación ni inicio automático |
| 17 | Fuentes públicas consultadas | Citas en 02/03/06 y registro 08 |
| 18 | Decisiones pendientes de aprobación | 07, lista priorizada y validadores |

**Estado de entrega:** estudio documental sometido a validación. No se declara terminada la transformación funcional, probada la futura demo o autorizada la siguiente fase por publicar este expediente.
