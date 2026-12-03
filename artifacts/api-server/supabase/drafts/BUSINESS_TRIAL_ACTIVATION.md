# GO · Alta de empresa y prueba gratuita V1

## Estado de entrega

El código de API, iPhone, administración y las pruebas acompañan al borrador
`business_trial_onboarding.sql`. **El SQL no se ha aplicado a producción.**
`GO_BUSINESS_TRIAL_ONBOARDING` queda desactivado por defecto, de modo que
Railway y Expo conservan el flujo empresarial anterior mientras se autoriza
la transición. No configurar ni activar proveedor de SMS, WhatsApp o correo.
El borrador conserva los perfiles personales y el alta existente de Auth; no
reescribe roles, consentimientos ni usuarios antiguos. Cada alta nueva utiliza
un UUID emitido por la API y guardado localmente antes del primer envío, para
que un reintento no cree otra empresa. La selección de empresa se guarda por
cuenta y ninguna selección cambia permisos en el servidor.

## Orden obligatorio para activar

1. Confirmar desde el Supabase del proyecto `goapp` el esquema real, las
   políticas RLS, `admin_memberships`, `storage` y las migraciones ya aplicadas.
   El preflight existente es `booking_live_preflight.sql`; preparar uno específico
   para este cambio y ejecutar **solo consultas**.
2. Obtener un respaldo PostgreSQL **actual** del proyecto correcto, con esquema,
   datos, políticas, funciones y metadatos de Storage afectados. Registrar SHA-256,
   comprobar que incluye todas las migraciones presentes y **probar una
   restauración** en un entorno aislado. Conservar los respaldos anteriores.
   Sin restauración comprobada, detener la activación.
3. Revisar este SQL con el esquema alojado, registrarlo con la CLI de Supabase
   como migración nueva y probarlo en una base de prueba. Verificar las políticas
   de Storage, el rechazo de acciones anónimas y la conservación de negocios
   previos, dos empresas del mismo dueño, un dueño ajeno, usuario antiguo,
   suspensión, rechazo, corrección, auditoría y reserva no publicada tras
   aprobar. No reutilizar números de migración ni alterar los ya desplegados.
4. Obtener autorización expresa para aplicar esa migración concreta a Supabase
   real. Ejecutar solo la migración aprobada y cotejar sus efectos.
5. Establecer `GO_BUSINESS_TRIAL_ONBOARDING=enabled` **solo después** de
   confirmar el esquema. No modificar ninguna otra variable ni servicio.
6. Probar con cuentas sintéticas autorizadas de propietario, ADMIN y cliente:
   prueba aceptada → documentos privados → solicitud → ADMIN pide cambios,
   rechaza, aprueba, suspende y restaura → configuración solo de empresas
   aprobadas. Comprobar reingreso, 30 días desde aprobación, caducidad,
   cambio entre dos empresas, reserva cruzada y aislamiento respecto a DEMO.
7. Verificar la versión de GitHub MAIN, Railway, Metro 8088 e iPhone físico.
   **No actualizar 8089 automáticamente.**

## Límites deliberados

- Los avisos quedan registrados en `go_notification_outbox` y el estado de
  aprobación se consulta desde la aplicación. No hay proveedor seleccionado
  ni un trabajador de envío; **no se envían mensajes externos**.
- No se realizan cargos ni renovaciones automáticas. Si termina la prueba,
  el negocio conserva sus datos y pierde el acceso operativo hasta definir el
  alta comercial posterior.
- Los archivos se guardan en Storage privado con JWT, RLS y tamaño máximo
  5 MB. Solo la cuenta dueña y la administración autorizada pueden verlos.
- La aprobación y la restauración dejan `booking_enabled=false`. La
  publicación de reservas sigue su propio control de disponibilidad.
- Las decisiones y cambios de expediente se registran en
  `business_trial_audit`, sin copiar documentos ni datos fiscales al registro.
- No se migran las empresas locales de prueba ni los datos DEMO a Supabase.
- Antes de abrir el registro al público faltará publicar las versiones finales
  de las condiciones de uso y la política de privacidad junto al consentimiento.

## Validación local de código

`pnpm run typecheck` en `artifacts/api-server` y `artifacts/go-app-mobile`;
`node --test tests/business-access.test.mjs tests/business-trial-onboarding.test.mjs tests/business-enrollment-sql.test.mjs`
para API y `node --test tests/business-access.test.mjs tests/business-enrollment.test.mjs` para móvil.

## Reversión controlada

Antes de activar la bandera, el código anterior sigue funcionando. Si falla el
despliegue de API, volver al commit de servidor previamente verificado y mantener
la bandera desactivada. Una vez que existan solicitudes reales, **no** deshacer
el SQL con `DROP`, borrar documentos ni restaurar indiscriminadamente la base:
conservar el expediente y detener nuevas altas mientras se repara. Cualquier
restauración desde el respaldo se decide tras comparar los cambios legítimos
posteriores. Ningún paso de esta nota ejecuta la migración o reinicia Railway.
