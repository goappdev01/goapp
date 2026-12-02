# GO IA · medición y protección

## Fase 1. Medición

`ADMIN → Consumos → Consumo de IA` mantiene el consumo de GO en su apartado anterior. El nuevo panel requiere `ownership.manage` y una membresía propietaria activa en API y base de datos. El registro privado empieza al activar la captura. No se completa el histórico a partir del presupuesto acumulado del piloto.

La migración añade estructuras en `go_ai_private`. La API reutiliza el JWT del actor y la capacidad del servidor del presupuesto piloto. Los permisos de los objetos existentes se conservan. Cada intento abre una fila antes de la llamada, con la identidad tomada de `auth.uid()`. El registro conserva unidades declaradas por el proveedor, referencias técnicas y resultados. No conserva textos, audio, adjuntos ni respuestas. Tras un fallo de transporte o de conciliación, los importes y unidades ausentes quedan desconocidos. Una consulta puede incluir varios intentos.

`GO_AI_USAGE_ENABLED=true` habilita la captura en el backend. Configurar primero la ventana de retención desde ADMIN y verificar el servicio aislado. Antes de activar la captura real, verificar y autorizar expresamente la purga física en un cambio separado. `GO_AI_USAGE_ENVIRONMENT` identifica ese servidor con `demo`, `internal` o `production`. Sin valor explícito, el modo de prueba del motor se identifica como `internal`; el resto, como `production`. La búsqueda local DEMO, la reserva ordinaria y la lectura del dispositivo siguen sus flujos existentes sin consumo de proveedor.

Las tarifas entran en vigor en UTC y registran proveedor, modelo, moneda, unidades y fuente aportada por ADMIN. El tipo de cambio requiere fuente y fecha. El importe estimado se guarda con la versión que se aplicó a cada llamada. Cuando faltan datos, el panel muestra el subtotal conocido y cuántas llamadas carecen de coste. La facturación conciliada se registra por intento con importe, moneda y referencia oficial. El panel no atribuye facturas por prorrateo.

El panel usa periodos UTC, semanas desde el lunes e histórico paginado de 50 llamadas. La ventana de retención se aplica a los informes y a la vista de alertas y auditoría. El SQL de instalación no incluye purga física. El recuento del presupuesto y los límites DEMO conserva su ventana propia aunque ADMIN reduzca el periodo consultable. Las tarifas se conservan como configuración versionada.

## Fase 2. Protección DEMO

En un backend aislado con la captura marcada como `demo`, ADMIN puede fijar límites globales y por usuario. El servidor comprueba ambos bajo el mismo bloqueo de transacción al reservar capacidad para el intento. Los límites incluyen frecuencia, llamadas pendientes, tokens y euros diarios. Un intento incierto mantiene su reserva para el recuento del día. Si faltan unidades acotables o tarifa para el presupuesto configurado, la llamada DEMO no se invoca. Las suspensiones tienen vencimiento y el propietario puede levantar la pausa.

Una huella HMAC de texto normalizado permite contar repeticiones sin guardar el texto. Las alertas agregadas y los cambios de configuración quedan en el panel autorizado. Los módulos estructurados conservan su validación de servidor. El chat general en ese backend DEMO deriva a las funciones de GO, y la búsqueda y confirmación de reservas DEMO siguen en el flujo local existente. Esta fase no habilita controles nuevos en producción ni cambia el presupuesto anterior.

## Comprobación

Usar `tests/ai-usage.test.mjs` desde `artifacts/api-server`. Las pruebas ejecutan las migraciones en PostgreSQL embebido y simulan las llamadas al proveedor. Incluyen dos usuarios con consumo distinto, importes desconocidos, permisos, conciliación y límites DEMO. La comprobación de interfaz en un dispositivo requiere una sesión propietaria en un entorno de prueba. Los precios de las pruebas son datos sintéticos.

## Revisión SQL antes de producción

La versión presentada originalmente está preservada en el commit local `397bcac`. Supabase devolvió `Migration was declined` y su respuesta de herramienta no identificó la sentencia que activó el aviso. Una consulta posterior de solo lectura confirmó la ausencia de la tabla de consumo, de la función nueva y del registro de esa migración en el proyecto de producción.

| Operación en el SQL original | Alcance comprobado | Cambio en el candidato |
| --- | --- | --- |
| Seis `DELETE FROM` en las líneas 164–166 y 189–191 | Purga de filas antiguas de las tres tablas nuevas (`usage_attempts`, `usage_audit`, `demo_alerts`). Podía ejecutarse al primer acceso diario o al guardar la retención. | Retirada de la instalación y de la función. La antigüedad limita la consulta. La purga física requiere revisión independiente. |
| Tres reglas `ON DELETE`, líneas 29, 59 y 79 | Dos propagaban la eliminación de una cuenta a sus nuevas filas de consumo o alertas. Una ponía a nulo el actor de la auditoría nueva. Su instalación no borraba cuentas. | Retiradas. Así se evita añadir disparadores de clave foránea a `auth.users`. La identidad de la llamada sigue procediendo de `auth.uid()` en la función autorizada. |
| `REVOKE`, líneas 69, 86, 131 y 320 | Exclusivamente tablas nuevas y funciones nuevas. El `GRANT` de la línea 321 expone solo la función protegida al rol autenticado. | Se conservan para cerrar el acceso por defecto. Los permisos de los objetos preexistentes se comprueban antes y después en la prueba de instalación. |
| Siete `ALTER TABLE` | Seis activaban RLS en tablas nuevas. El séptimo añadía columnas a la tabla nueva de intentos. | Se conserva RLS. Las columnas están en el `CREATE TABLE`, sin modificación posterior de la tabla. |

Ambas versiones crean objetos con nombres nuevos y conservan intactos los objetos del piloto, `admin_memberships`, las cuentas y las reservas ordinarias. La capacidad del presupuesto se comprueba por lectura. Los cambios de configuración en tiempo de ejecución escriben en las tablas nuevas. El candidato queda local para revisión de PC1 y PC2. La instalación, la purga física y la activación del registro real requieren autorización y validación separadas.

Resultado aislado. Pasaron 30 pruebas del servidor, 4 recorridos DEMO y TypeScript. La prueba de instalación toma una instantánea de filas, ACL, definiciones de funciones, disparadores y política RLS antes del cambio. Simula una reversión transaccional, instala el candidato y comprueba la igualdad de la instantánea, el presupuesto y propuesta del piloto, y la visibilidad de una reserva ordinaria entre dos usuarios. Son datos sintéticos. No se aplicó la migración ni se publicó el candidato.

## Instalación y recuperación para revisión

El artefacto de instalación es [20261202060754_go_ai_usage_v1.sql](../../artifacts/api-server/supabase/migrations/20261202060754_go_ai_usage_v1.sql). Requiere el esquema privado del presupuesto piloto, la función `auth.uid()`, los roles de Supabase y la tabla `public.admin_memberships`. Crea seis tablas privadas con RLS, tres índices explícitos y dos funciones. Los cambios de permisos se aplican exclusivamente a los objetos nuevos. La función pública requiere un usuario autenticado y la capacidad del backend. Los informes y la configuración comprueban además la membresía propietaria activa. La instalación crea la fila inicial de configuración y no importa histórico.

1. Antes de una instalación autorizada, comprobar en una copia aislada que los nombres de los objetos nuevos están libres y que las dependencias coinciden. Guardar una copia recuperable y una instantánea de los permisos, políticas y metadatos de las dependencias. Conservar también el resultado de las comprobaciones de presupuesto, propuesta y reservas del piloto.
2. Mantener `GO_AI_USAGE_ENABLED` deshabilitado. Aplicar el archivo como una sola transacción mediante el mecanismo de migración autorizado. Si falla cualquier sentencia o comprobación previa a la confirmación, revertir la transacción completa. La prueba local reproduce esta recuperación y comprueba que la instalación puede comenzar de nuevo.
3. Tras confirmar una instalación autorizada, verificar las huellas e inventario de los objetos existentes, el acceso denegado sin propietario o sin capacidad y la continuidad del piloto. Activar la captura solo en un backend de prueba con `GO_AI_USAGE_ENVIRONMENT=demo`, después de configurar retención y tarifas con fuentes verificables.
4. Si aparece un problema tras confirmar, deshabilitar `GO_AI_USAGE_ENABLED` en el backend afectado para volver a la ruta de proveedor anterior y detener la medición y los límites nuevos. Si también falla el panel, recuperar la versión previa de la aplicación y del backend. Conservar los objetos y datos de consumo para diagnóstico, verificar las reservas ordinarias y el presupuesto piloto y mantener la captura deshabilitada hasta completar la conciliación. La retirada de objetos requiere una operación revisada y autorizada aparte.


## Integración controlada PC2: migración pendiente

La migración no está autorizada por esta integración. El servidor requiere `GO_AI_USAGE_SCHEMA_VERSION=20261202060754` además de `GO_AI_USAGE_ENABLED=true` para capturar consumo o aplicar límites nuevos. La variable de versión solo se configurará después de una autorización independiente, instalación y comprobación del esquema. Esta integración no establece ninguna de esas variables.

Sin la versión aprobada, las rutas de informes y escritura devuelven `AI_USAGE_MIGRATION_PENDING` sin acceder a los objetos SQL nuevos. El panel consulta únicamente sus capacidades autenticadas y muestra el estado pendiente, sin montar informes ni formularios. La conversación, voz, acciones personales y presupuesto piloto anterior mantienen sus mecanismos existentes. Un despliegue automático no activa la medición por sí solo.
