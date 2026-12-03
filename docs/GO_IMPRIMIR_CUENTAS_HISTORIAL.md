# GO Imprimir — cuentas, alta empresarial e historial personal

Estado local: 18 de octubre de 2026. Rama `codex/go-imprimir-agent5`.

## Recuperación y alcance

Se continuó sobre el trabajo existente, conservando los archivos no confirmados. La impresión como invitado, el acceso profesional anterior, las órbitas dinámicas, los enlaces privados, las tarifas, la cuarentena y el agente Windows ya formaban la base funcional. Los archivos parciales de cuentas se integraron y validaron sobre esa base; no se creó otro sistema de identidad.

Se completaron la interfaz ES/EN de cuentas, sus conexiones, las validaciones, el retorno de verificación y recuperación, el historial protegido, la solicitud empresarial pendiente y la apertura de configuración para titulares de empresas ya autorizadas. Se corrigió además la compatibilidad con la demo anterior: un endpoint desconocido devuelve HTML y no debe interpretarse como capacidades de autenticación ni dejar la web en blanco.

## Identidad y permisos

Supabase Auth de GO sigue siendo el único proveedor de identidad y contraseñas. Se reutiliza `supabaseRequest`, con la clave pública y el JWT del solicitante; no se crea una tabla de usuarios o contraseñas paralela ni se utiliza una clave de servicio para conceder permisos.

El recorrido profesional es:

1. Solicitar la creación de una cuenta.
2. Verificar realmente el correo mediante Supabase y acceder con la contraseña.
3. Presentar la solicitud empresarial mediante el RPC existente `public.submit_business_verification`.
4. Esperar la verificación empresarial por el mecanismo existente de GO.
5. Solo con titularidad y `businesses.verified=true`, habilitar el establecimiento en GO Imprimir y acceder a sus herramientas actuales.

Elegir «Profesional» no concede permisos. Los registros envían exclusivamente el rol no privilegiado `usuario`; los contratos rechazan roles, propietarios y aprobaciones enviados por el navegador. El servidor comprueba de nuevo la identidad en Supabase y la base de datos comprueba la autorización empresarial. Esta intervención no aprueba empresas reales.

La cuenta personal es opcional y sirve para pedidos propios en distintos establecimientos. El cliente invitado mantiene su recorrido y sus accesos privados. No se vinculan pedidos antiguos o de invitados por coincidencia de correo.

## API de cuentas

Base: `/api/go-print/accounts`.

| Método y ruta | Función |
| --- | --- |
| `GET /capabilities` | Disponibilidad real de cuentas y configuración de confirmación por correo; no afirma entrega de correo verificada. |
| `POST /register` | Alta en el proveedor existente, respuesta neutral `check_email`, sin sesión automática ni permisos empresariales. |
| `POST /login` | Acceso con comprobación de correo verificado en servidor. |
| `POST /refresh` | Renovación con verificación de la identidad devuelta. |
| `POST /recover` | Solicitud neutral de recuperación, con nonce de retorno ligado al navegador. |
| `POST /password` | Cambio de contraseña para la sesión verificada; contraseña mínima de 12 caracteres. |
| `GET /me` | Identidad comprobada en el proveedor. |
| `POST /logout` | Revocación de la sesión en Supabase y cierre local inmediato en la interfaz. |
| `GET /orders?offset=0` | Historial del cliente autenticado, paginado, entre establecimientos. |
| `GET /businesses` | Establecimientos del titular autenticado. |
| `POST /businesses` | Solicitud mediante el RPC empresarial existente, con estado pendiente. |
| `POST /shops` | Alta idempotente de GO Imprimir para una empresa ya verificada y del titular solicitante. |

Los errores de acceso y las respuestas de registro y recuperación no revelan si una dirección está registrada. Hay límites por conexión y por dirección resumida mediante hash, además de los límites del proveedor. No se confía en cabeceras de IP reenviada arbitrarias. Los límites en memoria son por instancia; una instalación con varias réplicas debe revisar su coordinación.

## Sesiones y recuperación

Los tokens de acceso y renovación solo se mantienen en memoria. Se reutiliza el coordinador de renovación existente, con protección frente a respuestas tardías y cambios de sesión. Cambiar de identidad limpia los datos de sesión anteriores; una respuesta pendiente no puede reponer el historial de otro usuario.

El enlace de verificación no se convierte en una autorización empresarial ni inicia silenciosamente una sesión: después de verificar, se solicita acceso. El retorno profesional conserva únicamente el contexto de interfaz `empresa=1`.

Para recuperar una contraseña, el navegador genera un nonce aleatorio de 32 bytes, válido durante 30 minutos. Solo ese nonce y su caducidad se guardan temporalmente en `localStorage`, nunca correo, contraseña ni JWT. El retorno debe coincidir con el nonce y no haber caducado. Un hash de sesión ajeno, sin ese vínculo, se rechaza. Los tokens se retiran de la dirección antes de mostrar la interfaz y se verifican en servidor antes de permitir guardar una contraseña.

La recuperación debe iniciarse y terminarse en el mismo perfil del navegador. Si el correo se abre en otro dispositivo o perfil, hay que iniciar allí otra recuperación. Los enlaces de invitado mantienen su formato y permisos anteriores.

## Persistencia e historial

Migración nueva, creada con Supabase CLI:

`artifacts/api-server/supabase/migrations/20261018143520_go_print_accounts_history.sql`

No crea tablas de identidad. Añade:

- Índice parcial `print_orders_personal_history_idx` para pedidos autenticados por cliente y fecha.
- `go_print_private.personal_history(integer)`: consulta limitada al `auth.uid()` del cliente, con 50 pedidos por página, activos primero e históricos después. Solo puede ejecutarla el rol interno `go_print_backend`; no abre las políticas generales de acceso entre empresas.
- `go_print_private.enroll_shop(uuid,text)`: comprueba titularidad y verificación empresarial, serializa altas concurrentes y respeta la configuración ya existente.

El historial devuelve metadatos mínimos, establecimiento, fechas, estado, modalidad, opciones, cantidades e instantánea económica cuando existe. No devuelve tokens de seguimiento, secretos de recogida, rutas de almacenamiento ni contenidos de documentos. La ficha vuelve a consultar el pedido mediante la API autorizada existente.

Se diferencian el historial del pedido y la conservación de sus originales. Un documento eliminado o caducado no se ofrece para descargar o reutilizar. No se ha creado una biblioteca permanente de archivos ni una vinculación automática de pedidos invitados. Se mantienen la retención, la limpieza y la cuarentena previas.

La migración se ejecutó únicamente en bases PostgreSQL temporales de pruebas. No se aplicó al servicio de demo en ejecución ni a producción.

## Estado real y dependencias

Operativo en la demo actual:

- Impresión como invitado y herramientas profesionales anteriores.
- Entrada opcional «Registrarse» del cliente.
- Acciones distintas «Acceso» y «Registrarse» en Profesional.
- Formularios ES/EN adaptables y navegación flotante; aviso correcto cuando las cuentas no están activadas.

Implementado y probado de forma aislada, pendiente de activación y comprobación real de infraestructura:

- Registro, confirmación por correo, recuperación y sesiones de cuentas personales.
- Solicitud empresarial y habilitación de GO Imprimir tras la aprobación existente.
- Historial personal real entre establecimientos.

La demo que permanece ejecutándose usa su backend local anterior, sin los nuevos endpoints de cuentas. La interfaz detecta esa ausencia y bloquea el registro, en lugar de simularlo. No se reinició el proceso para no perder su estado en memoria. No se enviaron correos reales, crearon cuentas reales ni mostraron pedidos ficticios como historial personal.

Para activar estas funciones en un entorno autorizado hace falta:

1. Integrar la API compilada y aplicar la migración en la base autorizada, bajo el procedimiento de aprobación correspondiente.
2. Conectar el mismo proyecto Supabase de GO, con `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` o `SUPABASE_ANON_KEY`, y las conexiones de GO Imprimir ya requeridas.
3. Activar `GO_PRINT_ACCOUNTS_ENABLED=1` y configurar `GO_PRINT_ACCOUNT_REDIRECT_URL`, por ejemplo `https://<dominio-autorizado>/imprimir/cuenta`. Esta intervención no cambió esas variables.
4. Mantener confirmación de correo activada y registro permitido en el proveedor. Configurar y verificar el transporte de correo y probar entrega, verificación, recuperación y caducidad reales.
5. Autorizar los retornos exactos del sitio, incluido el contexto `empresa=1` y el parámetro aleatorio `recovery_state`, conforme a las reglas de redirección del proveedor. No ampliar el permiso a dominios ajenos.
6. Verificar el circuito empresarial existente de GO; confirmar el correo no sustituye esa aprobación.

No se han modificado credenciales, permisos empresariales reales, autenticación global de GO, tarifas, cuarentena ni impresión física.

## Validación realizada

**328 pruebas aprobadas, sin fallos ni pruebas omitidas:**

| Grupo | Resultado |
| --- | --- |
| Web GO Imprimir | 150 aprobadas |
| API GO Imprimir | 89 aprobadas |
| PostgreSQL temporal, migraciones y regresión | 89 aprobadas |

Incluyen formularios estrictos, rechazos de roles y aprobaciones aportados por el cliente, correo no confirmado, identidad anónima o caducada, recuperación ligada al navegador, límites de intentos, renovación, actualización de contraseña con transporte simulado, aislamiento entre clientes y empresas, pedidos propios en dos establecimientos, colisiones con invitados, retención de metadatos sin originales, paginación y alta empresarial idempotente.

TypeScript de web y API y compilaciones Vite y API: correctos. El aviso de Vite sobre importación estática y dinámica de `qrcode` no impide compilar.

Comandos utilizados:

```powershell
node --test --test-reporter=spec artifacts/go-print-web/tests/*.test.mjs
node --test --test-reporter=spec artifacts/api-server/tests/go-print*.test.mjs
node --test --test-reporter=spec artifacts/api-server/supabase/tests/go-print*.test.mjs
node node_modules/typescript/bin/tsc -p artifacts/go-print-web/tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p artifacts/api-server/tsconfig.json --noEmit
node artifacts/go-print-web/node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/api-server/build.mjs
```

Los tests de identidad usan un transporte simulado de Supabase y HTTP de bucle local; las pruebas SQL usan PostgreSQL nativo temporal. No acreditan entrega real de correo ni aprobación de una empresa real.

En navegador se comprobó la demo compilada: invitado, apertura/cierre de registro ES/EN, acceso y cierre profesional con las credenciales ficticias locales existentes, formulario de registro y navegación. Se midieron anchos de 320, 375, 390, 430, 768 y 1280 píxeles, sin desbordamiento horizontal. Con altura reducida a 350 píxeles y contraseña enfocada, el campo y el control de retorno permanecen accesibles mediante desplazamiento. Es una comprobación de viewport; queda pendiente Safari físico con el teclado y las barras del iPhone.

## Archivos de esta intervención

Contratos:

- `lib/api-zod/src/go-print/accounts.ts`
- `lib/api-zod/src/go-print/index.ts`

API y persistencia:

- `artifacts/api-server/src/go-print/accounts-router.ts`
- `artifacts/api-server/src/go-print/router.ts`
- `artifacts/api-server/src/go-print/store.ts`
- `artifacts/api-server/supabase/migrations/20261018143520_go_print_accounts_history.sql`

Web:

- `artifacts/go-print-web/src/accounts.tsx`
- `artifacts/go-print-web/src/api.ts`
- `artifacts/go-print-web/src/main.tsx`
- `artifacts/go-print-web/src/staff.tsx`
- `artifacts/go-print-web/src/orbit-model.ts`
- `artifacts/go-print-web/src/orbital.tsx`
- `artifacts/go-print-web/src/styles.css`

Pruebas y entrega:

- `artifacts/api-server/tests/go-print-accounts.test.mjs`
- `artifacts/api-server/supabase/tests/go-print-accounts.test.mjs`
- `artifacts/go-print-web/tests/accounts.test.mjs`
- `artifacts/go-print-web/tests/orbit.test.mjs`
- `docs/GO_IMPRIMIR_CUENTAS_HISTORIAL.md`

Los artefactos de compilación y logs temporales están excluidos de Git. Los cambios anteriores del worktree se conservaron; esta lista no sustituye el inventario completo de todas las etapas.

## Demo disponible

No es necesario reiniciar. Las dos rutas devolvieron HTTP 200 con la nueva web, localmente y a través de la IP privada de Tailscale:

- Cliente: `http://100.105.48.111:5185/imprimir/demo-gregorio`
- Profesional: `http://100.105.48.111:5185/imprimir/demo-gregorio/panel`

El proceso de demo sigue en `127.0.0.1:5190` (PID 24108), detrás del puente privado `100.105.48.111:5185` (PID 9364). También permanece intacto el proceso local anterior de 5185 (PID 7404). No se reiniciaron ni se modificó Tailscale o el firewall. La comprobación física desde el iPhone corresponde al usuario.

No se hizo commit, merge, push, despliegue ni migración productiva.
