# Decisión de persistencia pendiente · Nelson / PC1 · #932 / #935 / #936

Estado: propuesta documental separada. NO contiene SQL ejecutable. NO se ha aplicado migración.

Antes de escribir DDL, PC1 debe identificar el motor común publicado de recogida (rama, SHA, contrato, rutas y migraciones autorizadas). Reutilizar su recurso canónico si existe. El canal pickup del catálogo no sustituye un pedido ni su autorización.

## Garantías que requiere PickupRepository

1. Resolver el JWT original y las membresías vigentes de cliente, comercio, organización y sucursal. No usar service_role, metadata editable ni IDs/roles del cuerpo como autoridad. Mantener el control interno ADMIN inicial, sin habilitación comercial automática.
2. Un solo registro lógico de encargo y sus líneas, términos, revisiones y propuestas. El cliente no elige customerId ni precio contractual. Referencias estables a catálogo y establecimiento; los productos libres no obligan a inventar catálogo ni precio.
3. Recibo de idempotencia durable por actor + clave, huella de términos, resultado original y conflicto si cambian los términos. Una respuesta perdida debe poder recuperarse tras reiniciar procesos, no mediante una caché en memoria.
4. Transacción con bloqueo común de capacidad por sucursal/franja y compare-and-swap de revisión. Dos procesos/dispositivos no pueden superar capacidad ni sobrescribir una edición aceptada. Incluir configuración y pedido habitual en esta garantía.
5. Validar en servidor los horarios existentes del negocio, zona horaria, antelación, disponibilidad de productos y capacidad. No confundir horario de recogida con reservas de profesional/mesa ni inventar precios.
6. Persistir sustituciones, mensajes y cambio de hora/importe con autor y aceptación del cliente. El acuerdo anterior se mantiene hasta aceptar la propuesta concreta; un sobrecoste solo queda autorizado para ese importe exacto. No reabrir estados terminales.
7. Proyección transaccional/outbox por ID y revisión, consumida por adaptadores GO existentes de Calendario/Listados/comunicación. Reintento deduplicado; no enviar notificaciones desde la transacción si el resultado externo es ambiguo. Nunca duplicar pedidos o eventos.
8. Lectura/escritura aisladas por cliente/comercio/sucursal/organización, RLS y permisos mínimos; acceso revocado o sesión caducada deniega cada operación. No exponer notas/preferencias privadas a otros negocios. Definir conservación mínima de mensajes, historial y claves sin registrar JWT ni contenido en logs técnicos.
9. Preferencias/configuración/habituales centrales recuperables entre dispositivos. Los borradores del móvil siguen siendo explícitamente locales hasta acordar sincronización; no prometer recuperación remota que no se ha implementado.

## Si hay brecha estructural real

Nelson decide recurso/tablas existentes que se amplían, índices de aislamiento y claves idempotentes, policies/RLS, triggers de revisión y la estrategia de bloqueo. Preparar entonces una migración autocontenida cronológica en artifacts/api-server/supabase/migrations/, con pruebas PostgreSQL aisladas de concurrencia, rollback, permisos y recuperación. Revisar impacto en pilotos y datos existentes y pedir la autorización específica correspondiente. Nada de SQL manual ni DDL destructivo, bases duplicadas, pagos o producción.

Criterios de aceptación antes de conectar el adaptador: dos instancias independientes, reinicio de servidor entre reintentos, concurrencia de capacidad/revisión, revocación, segregación entre empresas, outbox deduplicado, recuperación de respaldo autorizada si afecta datos existentes y vuelta atrás compatible sin pérdida. Las pruebas actuales usan un repositorio sintético de tests y NO cumplen por sí solas estos criterios centrales.
