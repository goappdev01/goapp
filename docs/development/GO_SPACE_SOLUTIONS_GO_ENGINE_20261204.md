# GO Espacios · soluciones y ejecución mediante GO · 04/12/2026

Continuación de PR #79 en `codex/pc1-space-solutions-20261204`, base desarrollo
f5f1df48 y dependencia de infraestructura DEV #73. No hay merge, SQL, despliegue,
reconstrucción, compras ni inferencia ejecutados por esta intervención.

## Recorrido implementado

1. Incidencia: tarjeta compacta con estado, responsable y próxima actuación.
2. Solución: propuesta breve manual o borrador directo en GO IA central. Detalles
   de materiales, proveedores y comparaciones anteriores siguen disponibles bajo demanda.
3. Acción: abrir el compositor GO existente con contexto autorizado ya completado;
   seleccionar destinatario/canal y confirmar con GO. No se envía al abrir el borrador.

Cuatro acciones orbitales compactas (proponer, ejecutar GO, materiales, seguimiento)
y GO IA central. Geometría circular sin modificar el Landing aprobado del módulo.
Los tres contadores de incidencias usan el mismo estado rojo/amarillo/verde que
los planos y puntos 3D. Proponer/elegir no ejecuta nada ni cambia a amarillo.
Un GO confirmado en el registro canónico inicia gestión; la resolución definitiva
continúa requiriendo confirmación expresa. Los estados resueltos históricos no se reescriben.

## Motor único y autoridad

`lib/goModuleHandoff.ts` es un puente de composición, no un ejecutor. Solo el token
opaco entra en rutas; el contexto queda en memoria, por cuenta y con caducidad.
`app/index.tsx` sigue utilizando `loadGoIntoForm`, `sendGo`, el selector de contactos
nativo y `goLogStore`. Un borrador ajeno no se sobrescribe silenciosamente.
`moduleOrigin` vincula usuario, espacio, incidencia, versión, solución y petición.
La información se incorpora únicamente al GO correspondiente y se limpia al salir
por los flujos existentes, cargar otro GO o cambiar la sesión. No se registran en
consola los datos personales del GO originado por esta integración.

El seguimiento lee `goLogStore` después de confirmar el almacenamiento, no el
retorno anticipado de `addLogEntry`. Las evidencias son:

- `recorded_internal`: actuación guardada en GO.
- `scheduled`: programación guardada, todavía no ejecutada.
- `channel_opened`: WhatsApp/marcador abiertos; envío, entrega o llamada SIN confirmar.

La aplicación no dispone en esta base de mensajería GO general con recibo servidor.
`deliverBookingMessage` exige una reserva autorizada: no se inventan reservas para
comunicar incidencias. Compras/contrataciones externas tampoco tienen un recibo
operativo general. Solicitar presupuesto, profesional, servicio o materiales mediante
GO prepara el canal real; no equivale a contratar o pagar.

## Calendario y avisos

Actuación y plazo se mantienen separados; un plazo no inventa fecha de calendario.
La fecha confirmada y recordatorios seleccionados se transfieren al GO. El calendario
único ya consume esas mismas `GoEntry`; no se insertan eventos en otra agenda.
El runtime central conserva permisos y preferencias de notificaciones.

`goModuleFollowup.ts` proyecta únicamente registros canónicos propios y del contexto
actual. La fuente identificada de `GoNotificationContext` avisa de falta de fecha,
responsable y vencimientos sin reemplazar otros avisos GO. No hay un almacén ni
motor de avisos nuevo. La falta de respuesta requiere recibo servidor y plazo real;
un canal abierto o una marca de tiempo local nunca bastan para declararla.
`useSpaceGoActivity` actualiza la incidencia mediante su gateway original, conserva
el anclaje y no reabre incidencias solucionadas ni atribuye un GO antiguo a una reapertura.

## Compras y contratación

Materiales: `prepareSolutionShoppingCommand` utiliza `shoppingEditor` y el dispatcher
`runShoppingOperation`, incluyendo revisión y operación idempotente. Se abre la
lista canónica de GO Compras; guardarla NO acredita una compra. El vínculo privado
`shoppingLinks` conserva atribución por incidencia/modelo/solución. No hay precios,
existencias o enlaces inventados ni un segundo comparador de cestas. Unidades o
cantidades incompatibles exigen revisión y nunca se redondean silenciosamente.
También se puede preparar una solicitud de materiales con el GO común.

`goSolutionCommercial.ts` prepara las modalidades incluido_profesional, independiente
y complementario. Todas quedan `enabled:false`, `billingEnabled:false`; ninguna
preferencia local otorga permisos. Nelson debe concretar la autoridad central de
contratos, habilitación empresarial, APIs comerciales/afiliación y confirmaciones
reales de ejecución antes de activarlos. No se han aplicado migraciones ni tarifas.

## Privacidad, teclado y conservación

Solo se incluye ubicación tras elegirla. Las fotografías se seleccionan expresamente;
los canales actuales no acreditan el envío de adjuntos privados: se mantiene ese
límite visible y no se introducen rutas privadas en mensajes o enlaces públicos.
Los destinatarios se eligen en GO; no se importa automáticamente el directorio
legacy sin separación por cuenta. Nombres personales de ejemplos retirados de
la interfaz; se conservan identificadores y datos históricos.

Teclado: `useGoNoteKeyboard`, `KeyboardAwareScrollViewCompat` y el control común
`GoKeyboardDismissControl`. Pulsación reconocida, actividad y duplicados bloqueados.
Atrás/Cerrar conservan lateralidad, orden y posición personalizada. Los formularios
se cierran tras guardar, retienen el borrador ante fallos y no descartan datos sin aviso.

Persistencia nueva de soluciones/proveedores sigue local y privada, como PR #79;
no se anuncia sincronización remota que no existe. No se han alterado originales,
modelos, incidencias, demo Miguel 6465aa04/tag, 8088, 8090, PC2/PC3 ni producción.

## Validación física pendiente · PC1 8089

Abrir `exp://100.105.48.111:8089` → GO Espacios → Incidencias / Soluciones → tarjeta.
Proponer/usar solución → Ejecutar GO → canal/destinatario → confirmar con GO.
Volver a la incidencia y consultar Seguimiento. Para prueba sin terceros, programar
una actuación propia. Revisar fecha/recordatorios en calendario y avisos centrales.
Confirmar resolución solo tras comprobarla. Probar teclado y lateralidad en iPhone.
Las pruebas automatizadas usan fixtures; no equivalen a entregas externas ni a validación física.

## Evidencia técnica

96 pruebas dirigidas correctas: contexto/privacidad GO, borrador IA, cantidades y
atribución de Compras, estados, avisos por fuente, teclado, geometría, edición y
retorno al mismo punto, versiones y conservación de la cola de 30 vídeos.
TypeScript móvil y control de cumplimiento correctos. Las tres expectativas
históricas obsoletas de la suite antigua siguen documentadas en el informe de PR79;
no se han alterado las funciones aprobadas para satisfacerlas.
La validación de bundle y SHA queda registrada en el comentario de entrega de PR79.
