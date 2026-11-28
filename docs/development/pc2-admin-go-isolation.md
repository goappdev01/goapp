# ADMIN GO — trabajo aislado en PC2

Preparación: 28/11/2026. Las dos instrucciones funcionales todavía no se han
recibido. No se han iniciado misiones anteriores ni la fábrica.

## Identidad y punto de partida

- Equipo observado: `DESKTOP-D05P009`, entorno PC2 de esta sesión.
- Repositorio: `https://github.com/goappdev01/goapp.git`.
- Base obtenida por fetch: `f861351cb9820e04c2bd3138b1d1879c5f4824c4`,
  «Añadir contexto temporal y consultas seguras a GO IA».
- Worktree exclusivo: `D:/GO-Codex-Agentes-Restaurados/goapp-pc2-admin-go-20261128`.
- Rama: `codex/pc2-admin-go-20261128`.
- La consulta de Git actualiza referencias remotas; no actualiza la rama local
  MAIN ni el checkout servido. MAIN local sigue en `90747de967e33bf85eefc9f3f7f1487c2ea2781f`.
- La identidad comercial TESO SYSTEM y el saldo de créditos no se deducen del
  hostname o del repositorio; no se han cambiado cuentas ni facturación.

## Avances preservados

El checkout original `AGENTE 4-UX VISUALES PEQUEÑOS` permanece en
`codex/agent-4-visual-go-v1`, SHA `75cfd6a2a507cac9f02d2085b8e4c67bce12935e`.
Conserva sus modificaciones pendientes en `app/index.tsx`, `AgendaOperativa.tsx`,
`empresa/EmpresaConfigScreen.tsx` y `empresa/EmpresaPanel.tsx`; también los archivos
sin seguimiento de pruebas de fichas y `booking-phase-production-review-20261115/`.
No se han copiado, descartado, guardado en stash ni integrado esos cambios.
No se ha accedido a PC1 ni se conoce su diff local de GO Espacios.

## Superficies compartidas: revisión puntual antes de modificar

Rutas relativas al repositorio; salvo el servidor, bajo `artifacts/go-app-mobile/`:

| Área | Archivos o familias | Criterio de coordinación |
| --- | --- | --- |
| Landing y montaje | `app/index.tsx`, `app/_layout.tsx`, `components/landing/` | Evitar cambios salvo conexión mínima requerida por una misión. No reordenar órbitas ni contextos. |
| ADMIN | `components/empresa/GoAdminDashboard.tsx`, `GoRoadmapScreen.tsx`, `AdminScreen.tsx` | Preferir componentes nuevos contenidos dentro de ADMIN y enlaces pequeños. |
| Navegación y ergonomía | `components/DraggableFAB.tsx`, `components/ui/GoNavigation*`, `GoCloseButton.tsx`, `hooks/useGoNoteKeyboard.ts` | Reutilizar contratos existentes; no cambiar el motor transversal por una necesidad local. |
| Identidad y permisos | `contexts/GoAdminAccessContext.tsx`, `GoViewContext.tsx`, `GoBusinessAccessContext.tsx`, `data/adminAccess.ts`, `data/businessAccess.ts` | Conservar comprobación real de identidad y separación ADMIN/EMPRESA/USUARIO. |
| Módulos empresariales y espacios existentes | `components/empresa/EmpresaPanel.tsx`, `EmpresaConfigScreen.tsx`, `EmpresaSetupGuide.tsx`, `contexts/GoBusinessConfigContext.tsx`, `data/synchronizedBusinessConfig.ts` | Alto riesgo de cruce con GO Espacios. No modificar configuración, plano, recursos ni persistencia por anticipación. |
| Servidor transversal | `artifacts/api-server/src/middleware/requireAdmin.ts`, `src/lib/adminPermissions.ts`, `src/routes/admin.ts` | Solo inspección necesaria; cualquier cambio debe estar autorizado por la misión. |
| Textos comunes | `i18n/translations.ts`, `contexts/LanguageContext.tsx` | Añadir claves específicas sin reescribir bloques ajenos. |

No se ha identificado un módulo independiente denominado GO Espacios en el MAIN
consultado. Sí existen espacios/zonas en el asistente empresarial. Esta tabla es
un mapa preventivo de dependencias, no una afirmación sobre archivos que PC1 haya
modificado. Antes de integrar, contrastar con el diff entregado por PC1.

## Entorno de pruebas

- Puerto seleccionado: **8091**. Comprobado sin listener y mediante apertura y
  cierre temporal de sockets exclusivos IPv4/IPv6. No queda reservado: volver a
  comprobar inmediatamente antes de arrancar el servidor de pruebas.
- Servidor de pruebas todavía **no iniciado**, pendiente de las dos misiones.
- 8088 continúa con PID 9724 y 8089 con PID 6064 al preparar este relevo;
  no se reinician ni actualizan sus checkouts.
- Sin instalaciones, cambios de firewall, túneles, Tailscale, secretos ni API.
- El worktree nuevo no incorpora `.env.local` ni dependencias. Usar las
  dependencias existentes cuando proceda, sin modificar su contenido. Cualquier
  configuración local futura será exclusiva del puerto de pruebas y no se
  publicará en Git. No habilitar escrituras ni inferencias por abrir la interfaz.
- La conectividad física iPhone → 8091 no está comprobada. Si el firewall privado
  bloquea el puerto, documentarlo y coordinar la autorización concreta; no ampliar
  reglas ni redirigir puertos de producción automáticamente.

## Ejecución e integración posterior

Ejecutar las dos misiones en el orden recibido, con pruebas proporcionales y
registro de archivos/hunks cambiados. Separar los cambios de cada misión.
No hacer push, merge, despliegues ni modificaciones en MAIN, pilotos o producción
sin nueva autorización. Las autorizaciones históricas de publicación no se
aplican a este encargo aislado. No activar la fábrica ni automatizar tarjetas.

Antes de integración autorizada: consultar origin/main, comparar el trabajo de
PC1 y el diff de esta rama, preservar todos los avances y resolver solo cruces
reales. No realizar reset, clean, force push ni sustituciones completas de
archivos compartidos.

## Registro de modificaciones

Preparación: únicamente este documento, sin commit ni cambios de código.

| Misión | Estado | Archivos modificados | Validación |
| --- | --- | --- | --- |
| ADMIN 1 | Acceso directo a ADMIN implementado | Ver registro posterior | 46 pruebas dirigidas y TypeScript |
| ADMIN 2 | Pendiente de recibir instrucción | Ninguno | Pendiente |

## Actualización de autorización del propietario

Después de esta preparación el propietario indicó expresamente que los cambios
son definitivos: pruebas, commit/push a MAIN, Railway cuando corresponda y código
actualizado servido por **8088 y 8089 de PC2**. Esta autorización posterior
sustituye las restricciones iniciales de no publicación y congelación de 8089
para estas dos misiones. No autoriza intervenir en PC1 ni activar la fábrica.

## ADMIN 1 — acceso desde Landing

Base de la misión: `f861351cb9820e04c2bd3138b1d1879c5f4824c4`.
Responsable de esta modificación: sesión del Agente 4 en PC2. La distribución
previa de worktrees identifica al Agente 1 como responsable histórico del Landing;
PC1 no está accesible entre las sesiones conectadas consultadas y no se inspecciona
su trabajo. La futura integración de GO Espacios debe revisar los cuatro hunks de
`app/index.tsx`: imports, apertura administrativa, cálculo de nueva posición y render.
No se cambian las órbitas existentes, sus posiciones, el motor de navegación,
los proveedores de permisos ni los archivos empresariales compartidos.

Archivos funcionales modificados:

- `artifacts/go-app-mobile/app/index.tsx`: una nueva órbita secundaria ADMIN,
  visible solo con identidad autenticada y autorización efectiva; reutiliza
  `handleOpenAdmin`, `handleSelectOwnerView` y el único `GoAdminDashboard`.
  Añade invalidación de aperturas tardías al cambiar sesión/desmontar y bloqueo
  de doble pulsación. No introduce una URL/deep link administrativo nuevo.
- `artifacts/go-app-mobile/components/landing/LandingAdminShortcut.tsx`: círculo
  oscuro, texto blanco y escudo, mismo diámetro secundario y mínimo táctil 44 pt.
- `artifacts/go-app-mobile/components/landing/landingAdminPlacement.ts`: posición
  exterior debajo de AJUSTES y al lado de CHAT/DEPORTE; usa geometría real,
  lateralidad, área segura y obstáculos sin mover círculos existentes. En tamaños
  muy estrechos donde QR ocupa ese hueco, solo ADMIN utiliza el hueco exterior
  seguro más cercano. No se garantiza la posición preferida si físicamente no cabe.

`Cambiar de usuario` ya era el texto publicado de `context_change` en español
y `Switch user` en inglés; no se modifica lógica ni traducciones ya correctas.

Pruebas modificadas/añadidas:

- `tests/admin-access.test.mjs`: aserción actualizada al control de entrada reforzado.
- `tests/landing-admin-direct.test.mjs`: visibilidad independiente del contexto
  visual, reutilización de entrada OWNER/técnica, sesiones obsoletas, doble envío,
  geometría en cinco dispositivos, tres tamaños, dos lateralidades y presentaciones
  ADMIN/USER, conservación de controles y contratos existentes.
- `tests/admin-route-boundary.test.mjs`: peticiones HTTP loopback al middleware
  real, con respuestas sintéticas de identidad/membresía; deniega ausencia/caducidad
  de sesión, roles falsificados, revocación y pertenencia a otra cuenta. No se cambian
  datos o permisos de producción. Las pruebas anteriores de contexto y panel ADMIN
  también se ejecutan: total **46 superadas**, TypeScript y `git diff --check`.
- Inspección de representación web de la geometría y componente en tamaño habitual;
  no equivale a ejecutar GO en iOS. Pendiente prueba física autenticada con OWNER,
  técnico, particular y empresa, retorno y texto ampliado en iPhone.

La revisión automática rechazó el arranque de Metro de pruebas 8091 mediante
`Start-Process` con **blocked by policy**. No se inició y no se reintentó por otra
vía. No se presenta 8091 como validado ni se eluden restricciones.

### Publicación y recuperación de servido

Código publicado y probado en `18b2796f1fcd3154a993c7d030d9c0e7f98e1486`.
8088 se actualizó mediante fast-forward sin reinicio (PID 9724), conservando su
configuración de API y el cambio generado local en `expo-env.d.ts`.

8089 tenía el checkout histórico `ceafd940209c093e92a2f7bac5cd8d137aa375bd`.
Tras la autorización expresa de actualización se conservó su copia independiente,
sus archivos locales y sus dependencias. El proceso antiguo funcionaba con
`CI=1`: no vigilaba el código y seguía devolviendo un bundle antiguo aun con
el checkout actualizado. Se ajustó exclusivamente el SHA en su `owner-expo.json`
local y se reinició mediante `Start-GO-Expo-8089.ps1`, sin modificar el lanzador,
host, puerto, Tailscale, configuración de API ni el interruptor de la fábrica.

La compilación nueva detectó que faltaba `expo-sharing`, incorporado a MAIN
después de la antigua congelación. Se recuperó únicamente la versión 58.0.23
desde el paquete ya disponible en la caché local de PC2, sin descargas,
instalaciones generales, sustituciones o cambios del lockfile. Se refrescó
8089 para que su mapa de archivos de CI detectara esa dependencia. PID final
observado 13452; manifiesto y bundle iOS HTTP 200, con los identificadores de
ADMIN y la URL autorizada de producción presentes.

Railway `goapp-api`, production: despliegue `66691245-25d3-419f-b5bd-22e55815ce11`,
SHA del código anterior, SUCCESS y arranque confirmado. `/api/healthz` HTTP 200;
`/api/supabase/admin/access` y `/api/supabase/admin/module-publication` sin sesión
responden HTTP 401. Ninguna de estas comprobaciones crea datos ni inferencias.
Los commits posteriores exclusivamente documentales no cambian el JS probado.
