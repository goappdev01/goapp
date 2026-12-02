# GO IA · medición y protección

## Fase 1. Medición

`ADMIN → Consumos → Consumo de IA` mantiene el consumo de GO en su apartado anterior. El nuevo panel requiere `ownership.manage` y una membresía propietaria activa en API y base de datos. El registro privado empieza al activar la captura. No se completa el histórico a partir del presupuesto acumulado del piloto.

La migración añade estructuras en `go_ai_private`. La API reutiliza el JWT del actor y la capacidad del servidor del presupuesto piloto. No comparte una clave de servicio ni identidad de reserva. Cada intento abre una fila antes de la llamada, con la identidad tomada de `auth.uid()`. El registro conserva unidades declaradas por el proveedor, referencias técnicas y resultados. No conserva textos, audio, adjuntos ni respuestas. Tras un fallo de transporte o de conciliación, los importes y unidades ausentes quedan desconocidos. Una consulta puede incluir varios intentos.

`GO_AI_USAGE_ENABLED=true` habilita la captura en el backend. Configurar primero la retención desde ADMIN y verificar el servicio aislado. `GO_AI_USAGE_ENVIRONMENT` identifica ese servidor con `demo`, `internal` o `production`. Sin valor explícito, el modo de prueba del motor se identifica como `internal`; el resto, como `production`. La búsqueda local DEMO, la reserva ordinaria y la lectura del dispositivo siguen sus flujos existentes sin consumo de proveedor.

Las tarifas entran en vigor en UTC y registran proveedor, modelo, moneda, unidades y fuente aportada por ADMIN. El tipo de cambio requiere fuente y fecha. El importe estimado se guarda con la versión que se aplicó a cada llamada. Cuando faltan datos, el panel muestra el subtotal conocido y cuántas llamadas carecen de coste. La facturación conciliada se registra por intento con importe, moneda y referencia oficial. El panel no atribuye facturas por prorrateo.

El panel usa periodos UTC, semanas desde el lunes e histórico paginado de 50 llamadas. Al reducir la retención se eliminan registros anteriores de inmediato. El resto de la limpieza se ejecuta en el primer acceso de cada día. Las tarifas se conservan como configuración versionada.

## Fase 2. Protección DEMO

En un backend aislado con la captura marcada como `demo`, ADMIN puede fijar límites globales y por usuario. El servidor comprueba ambos bajo el mismo bloqueo de transacción al reservar capacidad para el intento. Los límites incluyen frecuencia, llamadas pendientes, tokens y euros diarios. Un intento incierto mantiene su reserva para el recuento del día. Si faltan unidades acotables o tarifa para el presupuesto configurado, la llamada DEMO no se invoca. Las suspensiones tienen vencimiento y el propietario puede levantar la pausa.

Una huella HMAC de texto normalizado permite contar repeticiones sin guardar el texto. Las alertas agregadas y los cambios de configuración quedan en el panel autorizado. Los módulos estructurados conservan su validación de servidor. El chat general en ese backend DEMO deriva a las funciones de GO, y la búsqueda y confirmación de reservas DEMO siguen en el flujo local existente. Esta fase no habilita controles nuevos en producción ni cambia el presupuesto anterior.

## Comprobación

Usar `tests/ai-usage.test.mjs` desde `artifacts/api-server`. Las pruebas ejecutan las migraciones en PostgreSQL embebido y simulan las llamadas al proveedor. Incluyen dos usuarios con consumo distinto, importes desconocidos, permisos, conciliación y límites DEMO. La comprobación de interfaz en un dispositivo requiere una sesión propietaria en un entorno de prueba. Los precios de las pruebas son datos sintéticos.
