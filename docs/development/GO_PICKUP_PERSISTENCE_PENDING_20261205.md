# Recogida común · pendientes de activación DEV · 06/12/2026

La propuesta y los resultados vigentes están en
[GO_PICKUP_POSTGRES_REVIEW_20261206.md](GO_PICKUP_POSTGRES_REVIEW_20261206.md).
Este estado sustituye los bloqueos técnicos iniciales conservados en Git.

## Resuelto y probado aisladamente

- Mismo `pickupService` de #932/#935/#936, adaptador PostgreSQL real, idempotencia,
  capacidad, revisión, propuestas y presupuesto en una transacción.
- Establecimiento existente como ámbito v1: branchId = businessId; no nueva empresa
  ni tabla de sucursales. Contrato comunicado a PC1 en #932.
- Resolver canónico del editor y catálogo, precios/ofertas/extras/restricciones por
  canal pickup, selección compartida y filtro de productos por referencia.
- Runtime conectado al pool/verificador existentes y cerrado por defecto, con
  comprobación explícita de DEV/proyecto/protocolo; sin configuración central nueva.
- Recepción en Operaciones diarias → Pedidos mediante el panel común.
- Referencias externas SET NULL y minimización transaccional al eliminar padres;
  sin cascadas de pedidos, sin bloquear borrados legítimos ni recuperar resultados
  privados por replay. No hay un nuevo endpoint de eliminación de cuentas.
- Persistencia entre conexiones/reinicio, concurrencia, RLS, copia/restauración,
  compatibilidad de pilotos y pruebas del operador SQL sin SUPERUSER/BYPASSRLS.

## Pendiente real

1. Autorización del propietario para aplicar exclusivamente
   `20261206044757_go_pickup_persistence_v1.sql` en Supabase DEV, tras revisar
   objetos, hooks, permisos, hash y procedimiento del informe.
2. Preflight del esquema/roles/FK/trigger efectivos y recuperación específica antes
   de esa aplicación; integración y despliegue DEV por el flujo autorizado.
3. Activación acotada mediante variables existentes del servidor y prueba con
   identidades sintéticas autorizadas, nunca cuentas/negocios reales.
4. Confirmación PC1 de consumidores comunes del outbox para Calendario/Listados/
   avisos. La salida durable no acredita notificación externa ni entrega en segundo
   plano; lectura y recepción HTTP/panel sí están probadas en PostgreSQL aislado.
5. Decisión humana de base jurídica/plazo de conservación y QA física iPhone.

No se ha aplicado SQL central, activado un piloto, cambiado permisos comerciales,
Metros, producción, MAIN o fábricas. El router conserva la respuesta de dependencia
pendiente mientras no exista la configuración DEV y el protocolo requeridos.
