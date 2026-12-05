# Consolidación general de GO en desarrollo

Estado: candidato de integración de la PR #112; pendiente de fusionar y verificar despliegue y servido exacto. La autorización del propietario permite la integración general y el despliegue exclusivo de Railway DEV sin una aprobación física por tarjeta. La comprobación física conjunta sigue pendiente, para COMPROBAR.

## Alcance incorporado

| Trabajo | PR y tratamiento |
|---|---|
| Reservas y Calendario | Estabilización #87–#90, calendario privado del compositor GO #107, base API #104. Una proyección compartida, conservación de guardados ante respuestas no autoritativas y confirmación original. |
| Sincronizador DEV | #73 mediante candidato #108. Se conserva el sincronizador común, la protección de checkouts divergentes y el sello de JavaScript. No se crea otro watcher. |
| GO VISUAL | #74 mediante #110. Contratos, selección de zonas y configuración privada reutilizada por Espacios y catálogos. |
| Landing y gestos | #90, #93, #94, #95. Geometría, fluidez de Calendario, cierre común por degradado y paso de página. |
| ADMIN | Roadmap Compras/Calculadora #91 y acceso a Compras en Módulos empresariales #92. Calculadora sigue informativa. |
| Compras y Supermercados | #75–#77 y #102, conservando el catálogo, decimales, listas, procedencia de precios y preferencias; favoritos de #83. |
| Encargos | Contrato #99 y consumidor #102. Permanece cerrado el envío remoto que carece de adaptador autorizado. La revisión sintética no crea un pedido. |
| GO IA y CHAT | #81–#83, #97–#98, #100–#101, #103, #105–#106 y #111. Un despachador central conserva herramientas, comunicación, tarjetas, compras, avisos y contexto. |
| GO Espacios | #79, #85, #96, conservando captura, modelos, incidencias, soluciones, opciones simple/avanzada y acceso realista durante la configuración. |
| Investigación y recuperación | #78, #80 y #84. Delta documental de #72 trasladado a DEV; su organización antigua se archiva como histórica y no sustituye la normativa vigente. |

Se fusionan las cabezas originales y los candidatos revisados con ascendencia conservada. Las equivalencias por cherry-pick de #86–#89/#107 están en la matriz histórica. No se cierran manualmente PR originales ni se eliminan ramas. GO Imprimir #64 queda fuera de esta consolidación.

## Compatibilidades y defectos corregidos

- El repositorio mixto conserva getAvailableDates obligatorio y reenvía el identificador de recurso exacto. Una empresa real no cae en datos de muestra.
- Calendario utiliza las mismas entradas y el mismo error de refresco que la proyección compartida de Reservas; no reconstruye una lista independiente.
- El despachador central encadena herramientas, comunicación y tarjetas, conservando las acciones de dispositivo y Compras. La limpieza de sesión cancela también borradores, lectura y micrófono.
- Se combinan la selección literal de lectura, el cursor de reanudación, la finalización del diálogo y el contexto autorizado de CHAT sin alterar las llamadas anteriores.
- Compras conserva creación idempotente y favoritos, opciones de catálogo y comandos de presupuesto compatibles. Las ofertas explícitamente gratuitas mantienen total cero; los precios desconocidos siguen desconocidos.
- Defecto comprobado de Avisos: el programador emitía recibos de seis campos y describeReminders exigía cuatro, indicando una alarma inactiva aunque existiera recibo confirmado. Se aceptan cuatro campos históricos o seis actuales validados; no se acepta éxito sin recibo, fecha, título y zona coincidentes.
- Las pruebas antiguas cargaban módulos parciales, omitían identidad de sesión, sustituían un wrapper con hijos por null y conservaban instancias obsoletas de almacenamiento tras reapertura. Se corrigen esos fixtures sin relajar la aplicación ni sus salvaguardas.
- Los perfiles EAS dejan de incluir un destino DEV literal. El build de voz exige GO_AUTHORIZED_DEV_API_URL, EXPO_PUBLIC_API_URL y EXPO_PUBLIC_DOMAIN coherentes, además de las variables de identidad ya exigidas. No se ejecuta ningún build EAS ni se cambian certificados.

## Validación técnica

- Instalación local offline con lockfile congelado. Sin nuevas dependencias, cambios del lockfile ni ejecución de scripts bloqueados.
- TypeScript de bibliotecas, móvil y API aprobado; build local API correcto. Exportación iOS JavaScript correcta, 3.007 módulos. No equivale a compilación nativa ni a medición en iPhone.
- 65/65 pruebas API, sin omisiones; 71/71 pruebas críticas de asistente, acciones y privacidad; 35/35 contratos GO VISUAL; 17/17 salvaguardas. CI de GitHub safeguards correcto en ac2d8b20620be4ec408e34f0c6d26152ee3fbaad; se vuelve a consultar el SHA final antes del merge.
- Batería móvil amplia: 1.109 aprobadas / 272 fallidas en 1.381. Repetición de los 21 archivos afectados tras los primeros ajustes: 467 aprobadas / 173 fallidas en 640. Repetición posterior de ocho suites afectadas: 242 aprobadas / 34 fallidas en 276. Última comprobación de Avisos/navegación y prueba específica del recibo: 49 aprobadas / 7 fallidas en 56. Son ejecuciones parcialmente solapadas, no se suman como casos únicos.
- La repetición de ocho suites deja sin fallos Reservas con su API de disponibilidad, el render adaptable de fichas, capacidad superior, Mensajes y Soluciones. La prueba específica de recibos actuales/históricos y los escenarios nativos de activación, revocación y reintento pasan tras corregir su incompatibilidad.
- La batería histórica completa NO está totalmente verde. Persisten pruebas de Compras que presuponen creación automática de listas o apertura directa al listado, extractores de código del Landing que no incluyen su nuevo contexto y comprobaciones literales de estructuras anteriores. También quedan casos heredados de configuración empresarial y ayudas pendientes de reconciliar. No se desactiva ningún test, CI o protección y no se afirma ausencia total de regresiones. Estos puntos quedan identificados para estabilización y comprobación conjunta.

## Filtro Nelson y limitaciones

No se añade ninguna tabla, columna, función SQL, trigger, política RLS o migración. No se aplica SQL. API y Supabase inspeccionados son DEV: entorno desarrollo y proyecto goapp. La comprobación de Auth/settings de Supabase respondió 200 con la clave configurada, sin consultar datos personales ni exponer la clave. Los destinos operativos se obtienen de variables locales o Railway; no se codifican en la aplicación.

| Pendiente | Operación aislada y requisito |
|---|---|
| Encargos remotos | Falta la persistencia canónica, autorización/RLS, transacciones, idempotencia durable y proyecciones del trabajo «Encargos de alimentación» (#932). Capacidades cerradas y 503 ante escritura no disponible. Nelson debe validar primero si se amplía el esquema existente; no se aplica migración. |
| Voz nativa y cámara continua | Requieren firma/build y dispositivo autorizado. El código integrado no convierte Expo Go en un build nativo. No se inicia un servicio de pago. |
| IA y catálogos reales | Los ensayos conservan el modo de prueba y las capacidades cerradas. No se inventan ofertas ni se realizan llamadas de pago. |
| Filtro automático de instrucciones | Se integra la revisión manual #111; la aplicación automática de preferencias queda sin activar hasta disponer del contrato de preferencias compartido. |
| Persistencia remota autenticada | Fixtures comprueban persistencia, duplicados y cuentas distintas. Sin credenciales de una cuenta sintética autorizada no se afirma una reserva remota completa ni reapertura física validada. |
| Medios privados de la demo | Tag go-espacios-demo-miguel-20261203 y originales conservados. La copia privada remota íntegra de medios sigue siendo un pendiente anterior; el push de código no acredita ese respaldo. |
| Regresión histórica restante | Conservar pruebas y resultados fallidos; resolver discrepancias de contrato y validar recorridos en iPhone, sin presentar una suite parcial como cobertura total. |

## Acceso de comprobación

La publicación se prepara únicamente en PC1 8089. 8088 y 8090 conservan sus procesos y versiones. No se modifican PC2/PC3, MAIN, producción, pilotos ni datos reales. Tras el merge, el sello en Ajustes y el JavaScript servido deben coincidir con el SHA consolidado; se comprueban fuentes además de manifiesto y HTTP.

Recorrido conjunto para COMPROBAR: iniciar sesión DEV → Landing y sus cuatro carruseles → Calendario/Reservas y confirmación → crear GO con calendario privado → ADMIN/Módulos y Roadmap → Compras → CHAT/GO IA sin ejecuciones reales → GO Espacios y sus incidencias existentes. La comprobación no autoriza compras, envíos reales, nuevas reconstrucciones ni consumos pagados.
