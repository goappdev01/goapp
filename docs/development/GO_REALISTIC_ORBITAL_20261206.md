# Modo realista 3D: separación funcional y navegación orbital

PC1, rama desde desarrollo 29eaf7f. Sin cambios de BD, backend, contratos económicos, cobros o proveedores. Los medios e incidencias conservan sus originales. La revisión de aislamiento se verificó antes del rediseño: 28 casos de cuentas/empresas, registros y selección exacta aprobados. No constituye una auditoría de producción.

## Inventario conservado

- Documento existente go_realistic_booking_dev_v1 por usuario y empresa; revisiones, cola de mutaciones, validación de ámbito, contratos simulados, tarifas y desglose.
- Zonas, plantas, estancias, biblioteca privada, confirmación de vinculación a empresa, versiones conservadas y captura con nuevas reconstrucciones deshabilitadas.
- Visor existente, navegación/zoom, selección de recurso original, anclajes revisados por versión, publicación autorizada y ocultación de modelos no autorizados al cliente.
- Repositorio y motor único de disponibilidad, HOLD, confirmación, cancelación y proyección de Calendario, con recurso exacto. No se crea otro formulario ni motor.

## Presentación

Entrada original: Empresa → configuración → Plano → Modo realista 3D. GO central y cuatro satélites del componente SpaceOrbitWheel: Servicio, Modelos, Recursos y Vista cliente. Cada área ocupa la superficie útil; Atrás vuelve a las órbitas y Cerrar sale. Plantas/zonas y detalles técnicos se abren bajo demanda. El visor recupera el ancho anteriormente reservado a toda una columna lateral. Teclado: su control solo aparece cuando está visible; ADMIN ajusta sus insets.

ADMIN GO → Modo realista 3D centraliza las tarifas de las empresas de prueba del propietario. Reutiliza RealisticContractSection en modo admin y el MISMO documento de la empresa; no copia ni migra modelos, contratos o configuraciones. Permite elegir la empresa existente. Los precios no se hacen globales ni se trasladan silenciosamente entre empresas.

En Empresa, Servicio permite consultar modalidades publicadas y confirmar únicamente contratación simulada. El almacén de esa vista recibe isAdmin=false: no basta con ocultar el editor. En ADMIN, la capacidad depende de propietario autorizado, vista ADMIN, identidad y empresa actuales, montaje y revisión. Cambio de empresa/perfil o desmontaje revoca los callbacks conservados.

Vista cliente muestra solo representación publicada, recursos y selección contextual. Disponibilidad y reserva abre BookingSearchOverlay, el mismo flujo transversal, decorando su repositorio con el identificador original del recurso. Fechas y horas se calculan con ese recurso exacto; si está bloqueado, no se ofrecen fechas porque otro recurso esté libre. HOLD y confirmación siguen en el repositorio original. La hora visualizada procede de la selección real del flujo compartido; sin hora conocida los estados siguen sin comprobar.

## Permisos y límites reales

Se conserva la habilitación actual exclusivamente DEV local, propietario autorizado y vista Empresa de prueba. Las cuentas sin autorización, vista USER, ADMIN sin contexto Empresa y empresas con autoridad registrada no acceden a este flujo de escritura local. No se habilita un acceso público nuevo ni se simulan permisos de backend o correspondencias registradas inexistentes. La edición de tarifas se ejecuta desde ADMIN GO, incluso si el propietario usa también Empresa. Las vistas cliente de esta entrega son una previsualización autorizada, sin publicar archivos en Internet.

## Pruebas

47 pruebas dirigidas de panel, visor, almacén, aislamiento y adaptación; 48 de disponibilidad/confirmación/reintentos del flujo transversal; 17 salvaguardas. TypeScript móvil y diff-check. Incluyen dos cuentas/varias empresas, respuestas tardías, edición denegada desde Empresa, callback ADMIN tras revocación, conservación de puntos y una reserva/calendario sin duplicados. Los renderizadores DOM y nativos se sustituyen explícitamente en los tests de lógica; no se atribuye a esas pruebas validación física de fuentes, tacto o teclado.

Pendiente de iPhone en PC1 8089: legibilidad de las cuatro órbitas, elección de empresa en ADMIN, formularios con teclado, área completa de visor, selección de punto/recurso y confirmación mediante Reservas. No editar tarifas reales ni iniciar capturas de pago. No iniciar otra tarjeta hasta aprobación física.
