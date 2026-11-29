# Fábrica GO/TESO · misión 01 · PC2 · 29-11-2026

Versión del paquete/motor: **2026-11-29-f02-mission01-1**. Contrato de misiones: **go-factory-missions/1**.
**Producción pausada. No se han ejecutado tarjetas de clientes, las 25 IMPRIMIR ni otra misión.**

## Inventario y continuidad

Base MAIN inicial inspeccionada: `d36154799ebe78baaa3060b818bf59f648b6178d`, tras cerrar las comprobaciones de GO Tableros y los dos Metros. Durante esta misión MAIN avanzó hasta `015b95a4ce61d828ed5f2871c52a42d57f4581d6` con las PR #20–22 de GO Espacios. No hay archivos de fábrica compartidos con esas publicaciones; se conservan al integrar. No se despliega ni altera por esta misión el trabajo del PC1. Trabajo en `codex/factory-f02-mission01-20261129`.

Se recuperan las modificaciones conservadas de `D:/GO-Codex-Agentes-Restaurados/goapp-factory-pc2-local`, base `77f0ec486d7fd7eb0ccb0ab120e1f004c68c5f00`, sin modificar ese worktree. También permanecen intactos `goapp-factory-coordinator`, `goapp-factory-integration` y las copias `RECUPERACION-fabrica-pc2-*` de 18-11. No se ha hecho reset, clean, borrado, copia de sesiones ni transferencia de credenciales de PC1.

El desarrollo recuperado aporta `factory_remote.py`, `factory_worker.py`, `factory_process.py` y el informe de recuperación, integrados sobre MAIN conservando el programador posterior de activaciones. Se resuelven únicamente los solapamientos de `orbit-v2.js` y `remote_panel.py`: etiqueta visual PARADO, cancelación de horarios al pausar, estado DETENIENDO y solicitud de parada sin afirmar que el árbol ya terminó.

En PC2, durante la inspección:

- No hay listener 8765 ni proceso de puente/worker encontrado. No se ha arrancado un segundo puente.
- Las rutas comprobadas `C:/GO-Puente-Codex`, `C:/Users/Usuario/GO-Puente-Codex`, `%LOCALAPPDATA%/GO-Puente-Codex` y el directorio de fuentes recuperadas no contienen una instalación original utilizable con `config.json`. No se inventa una base vacía para sustituirla.
- Faltan ubicación/configuración original verificada, `estado/coordinador.sqlite3`, almacén DPAPI original de autorizaciones/Trello y emparejamiento específico PC2. No se han buscado ni importado tokens/sesiones del PC1 para suplirlos.
- La consulta de tareas programadas ajenas a Microsoft no encontró una tarea GO/Codex/TESO/Expo/Fábrica aplicable. No se crea ni cambia ninguna.
- Metros 8088/8089 permanecen en los procesos verificados 6512/15068, con sus rutas, API y Tailscale intactos. No cambian fuentes móviles, GO Espacios, backend, Railway ni Supabase.
- Codex local: `C:/Users/Usuario/AppData/Local/OpenAI/Codex/bin/05cc0fd428644ef6/codex.exe`, versión `0.171.0-alpha.13.2`. Python existente 3.12.14 en el runtime de Codex. No se instala otro runtime.

El inventario de chats disponibles en esta sesión no muestra un agente/host PC1 al que coordinar directamente; no se han tocado sus procesos ni configuración. La guía de réplica de abajo permite revisar la integración en PC1, no afirma que ya esté aplicada allí.

## Codex oficial, identidad, cuota y permisos

Se comprobaron `codex --version`, `codex exec --help`, `codex login status` y las consultas oficiales App Server `account/read` y `account/rateLimits/read`, reutilizando `codex_quota.py`. La CLI está autenticada mediante ChatGPT y la consulta devolvió cuota disponible (3%/22% usado en las ventanas observadas). Esa instantánea no garantiza capacidad futura ni demuestra por sí sola que una etiqueta «TESO SYSTEM» esté vinculada al perfil F02. La comparación productiva utiliza la identidad firmada, nunca el nombre visual.

Se conserva `codex exec --json` con sandbox read-only/workspace-write, política de aprobación que no concede escalaciones y salida estructurada. No se usa `--yolo`, no se automatizan clics de aprobación ni se cambian políticas del dispositivo. La sesión la lee Codex local; nunca se copia `auth.json` ni tokens. El ejecutor filtra credenciales del entorno; no recibe credenciales Trello, GitHub, Railway ni Supabase. Cuota agotada o rechazo de permisos se conservan como bloqueo, sin otra cuenta, fallback de pago ni reanudación automática.

Las tres pruebas de ejecución del lanzador PowerShell se omiten cuando detectan `PSSecurityException`: la ExecutionPolicy actual bloquea esos scripts. La prueba de sintaxis sí es independiente. No se aplica `Bypass`, no se desbloquean archivos ni se altera la política; hace falta el procedimiento firmado/aprobado del propietario. La CLI Python de inventario/simulación no arranca el puente ni sustituye esa autorización.

Fuentes oficiales contrastadas el 29-11-2026:

- [Codex no interactivo](https://learn.chatgpt.com/docs/non-interactive-mode): ejecución JSONL, permisos explícitos y límites de la ejecución no interactiva.
- [Codex App Server](https://learn.chatgpt.com/docs/app-server): identidad y límites de cuenta. Consultar cuota no inicia una inferencia.
- [Opciones CLI](https://learn.chatgpt.com/docs/developer-commands?surface=cli): comprobar también la ayuda de la versión instalada, no inventar flags.

## Motor común y coordinador

Se mantiene **un solo coordinador** y su SQLite existente. No se abre SQLite sobre una carpeta de red ni se crea otro servicio/base en Supabase. F01 es PC1; F02 es el worker de PC2 con cuenta, worktrees, ramas y journal propios. Independencia del worker no significa conmutación del coordinador: sin el coordinador autenticado, F02 no reclama ni publica.

`FactoryReservation`/`ReservationRuntime`, la cola/autorizaciones A–D y los efectos existentes se conservan. El transporte recuperado usa `/remote/worker` del puente original, HTTPS privado existente, propietario Tailscale, HMAC, nonce, reloj y clave específica del worker cifrada con DPAPI. Sus recibos, eventos, parche y parada del Job Object son duraderos y verificables. Una entrega incierta no se ejecuta otra vez para intentar adivinar su resultado.

`factory_missions.py` añade al **mismo** coordinador el contrato `go-factory-missions/1`:

- Perfiles F01/PC1 y F02/PC2, identidad firmada exacta, cola tablero/lista, propietario Trello, allowlist tarjeta→versión y límites de intentos/tiempo. Los ejemplos tienen perfiles desactivados y allowlists vacías; no autorizan colas históricas.
- Admisión mediante transacción `BEGIN IMMEDIATE`, clave tarjeta+huella de comentario, ejecución y fencing token. Un comentario único del propietario y descripción vacía son datos comprobados; su texto no puede ampliar permisos ni cambiar ejecutables, destinos o recursos.
- Lease, heartbeat, detección de reloj regresivo y plazo máximo total. Expirar no prueba que un proceso murió: no se roba una misión/recurso caducado. Recuperar exige autorización, prueba de parada y conciliación de efectos.
- Exclusión entre protocolo antiguo y nuevo: la reserva anterior no se activa mientras haya misiones pendientes de conciliar; el protocolo nuevo no reclama mientras la reserva anterior esté produciendo, deteniéndose o en recuperación. Ambas comprobaciones usan la misma transacción/SQLite. No se ejecutan dos planificadores ajenos a los locks comunes.
- Recursos distintos de la tarjeta: `git:goapp:main`, `supabase:goapp:migrations` y `railway:goapp:production`. Se adquieren atómicamente y se conserva generación. El protocolo permite trabajos independientes y serializa los efectos compartidos. Trello no es un mutex.
- Pausa global e individual. Arrancar/reiniciar deja el protocolo globalmente pausado y conserva trabajos por revisar; las paradas del control original también lo pausan. El motor no convierte «comprobar» en aceptación física: «completada» requiere aceptación humana explícita.
- Registro limitado a claves, fábrica, fase/código y tiempo. No guarda texto de instrucciones ni credenciales en el audit del protocolo. El transporte existente sanitiza logs; journals y parches privados se conservan fuera de Git, sujetos a las protecciones locales.

`MissionRunner` coordina reclamar → preparar → ejecutar → pruebas → revisión de alcance/MAIN → publicación → verificación → comentario → movimiento → comprobar, mediante adaptadores de aplicación confiables. No admite comandos/URLs como adaptadores procedentes de Trello. Usa heartbeat, parada, checkpoints y recibo `uncertain` **antes** de cada efecto. El adaptador de verificación debe hacer la lectura autoritativa real; el resultado del modelo no es una comprobación.

**Límite de integración deliberado:** no hay adaptadores productivos de `MissionRunner` provisionados ni un registro productivo F02 habilitado. El ciclo completo se ha ensayado con adaptadores aislados; el transporte legado se ha probado por separado. Para activar ese ciclo común en una instalación real hay que vincular los adaptadores a las autorizaciones A–D, al transporte y a los verificadores existentes del coordinador, y probar sus permisos con el emparejamiento real. Una invocación sin todos los adaptadores falla antes de reclamar. No se declara ese recorrido conectado por el mero hecho de existir la clase o el API interno; no se expone un endpoint nuevo sin autenticación.

Las APIs de terceros no consumen nuestro fencing token como una transacción distribuida. El cierre preventivo, compare-and-swap de MAIN en el adaptador, reservas duraderas y conciliación evitan la repetición ciega; no se promete atomicidad universal sobre GitHub/Trello/Railway.

## Trello y almacenamiento de secretos

Se reutiliza OAuth oficial de Trello, PKCE, callback exacto, consentimiento del propietario y almacén DPAPI del puente. F02 no recibe ese almacén. No se solicita ni publica ningún token por chat, comentarios, GitHub o logs.

La configuración actual pide `read:board:trello`, `write:board:trello` y `offline_access`. Al recuperar el cliente original se debe verificar que permite la comprobación de identidad `/members/me`; si su contrato exige un scope adicional de lectura del miembro, deberá aprobarse en el consentimiento oficial, sin ampliar silenciosamente permisos ni pedir membresías/escrituras de cuenta.

Fuentes oficiales: [OAuth2 confidencial](https://developer.atlassian.com/cloud/trello/guides/rest-api/oauth-2-confidential-client-usage/), [configuración y scopes](https://developer.atlassian.com/cloud/trello/guides/rest-api/oauth-2-client-configuration/), [API Members](https://developer.atlassian.com/cloud/trello/rest/api-group-members/). No se ha autorizado un cliente nuevo ni llamado a Trello con datos reales en esta misión.

## Paquete e instalación reproducible Windows

El paquete público se construye desde los objetos del índice Git revisado, con ZIP determinista, manifest SHA-256 por archivo y sin `config.json`, estado, SQLite, DPAPI, logs, journals, notas sueltas ni sesiones. Nombre previsto: `packages/go-factory-f02-mission01-1.zip`; la suma está en el archivo `.sha256` y en la entrega. No basta renombrar una carpeta antigua para afirmar que el proceso cargó esta versión.

Desde las fuentes verificadas, usando **las rutas reales existentes** de Python/Codex:

```powershell
$python = 'C:\Users\Usuario\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
& $python .\factory_f02.py inventory --home 'RUTA_ORIGINAL_CONFIRMADA'
& $python .\factory_f02.py simulate
& $python .\factory_f02.py package --output "$env:TEMP\go-factory-f02-mission01-1.zip"
```

Extraer el ZIP solo a un directorio de fuentes nuevo explícito para revisión. Para recuperar una instalación ya existente, contrastar cada hash y no sobrescribir `config.json`, SQLite, DPAPI, autorizaciones, journals ni archivos locales divergentes. Reutilizar los originales del equipo/usuario correspondientes. Sin esos archivos, detener la instalación operativa y conservar el paquete; no generar credenciales o una cola nueva para aparentar recuperación.

`f02.example.json` documenta las rutas, perfiles, límites y puertos sin secretos. Los campos vacíos son bloqueos reales. El worker no abre un listener ni cambia 8765, 8088, 8089, túneles o Tailscale. No se ejecuta `--run` por instalar o importar el código.

Tras recuperar y verificar el coordinador, cuenta/clave propias y permisos del procedimiento Windows, los comandos existentes son:

```powershell
# Estado/control original, solo con el procedimiento de ejecución autorizado del propietario:
.\GO-Puente-Codex.ps1 -Accion Estado
# F02: solo tras emparejamiento, registro, cuota y autorización explícita posterior:
.\GO-Puente-Codex.ps1 -Accion Ejecutor
```

La pausa/parada se solicita en los controles originales del coordinador. No matar procesos ajenos ni inferir parada por ausencia del PID padre. `factory_worker.py --recover-delivery` solo reenvía el recibo de la entrega cuyo árbol vacío ya está acreditado; no vuelve a ejecutar Codex. No usarlo como desbloqueo de un trabajo aún vivo o de efectos ambiguos.

## Pruebas y bloqueos de cierre

Se ejecutan pruebas nuevas de carrera F01/F02, duplicidad, lease, reloj, cuota, permiso, pruebas fallidas, conflicto MAIN, pérdida de red, reinicio, pausa, trazabilidad y efectos ambiguos. El ciclo inocuo de simulación escribe únicamente `probe.txt` en un temporal y conserva «QA física pendiente». No es una inferencia de Codex ni una publicación real de tarjeta.

Las suites recuperadas se ejecutan por módulo en procesos aislados: la primera pasada global mostró contaminación entre fixtures y fallos que no se ocultan. Se corrigieron el acceso a una reserva ausente y expectativas antiguas de orden/etiqueta; se registran los resultados finales y skips en la entrega. No se afirma que las 453 pruebas iniciales hubieran pasado.

**F02-SMOKE-001 real pendiente de autorización específica del propietario:** un solo turno de la cuenta ChatGPT actual, sandbox solo lectura, sin herramientas ni escrituras, respuesta exacta `GO_F02_SMOKE_OK`. `factory_f02.py smoke-codex` exige `--confirm F02-SMOKE-001`, comprueba identidad/cuota antes y después y supervisa su árbol. No consume OpenAI API de pago ni prueba credenciales Trello. No se ejecuta por defecto ni como parte de `simulate`.

Bloqueos actuales: configuración/estado original no localizados en PC2; coordinador compartido no verificado; emparejamiento y vinculación F02 pendientes; procedimiento PowerShell bloqueado; adaptadores productivos del ciclo común no provisionados; prueba real todavía no autorizada. El modo seguro es **manual/pausado**. No hay activación de producción real ni tarjetas reclamadas.

## Réplica posterior en PC1

Revisar el mismo commit y manifest con el responsable del PC1. Aplicar fuentes sobre la instalación original solo después de confirmar su estado pausado/checkpoints y sus cambios locales; conservar su configuración, cola y vault. F01 conserva su propia identidad, F02 la suya. El registro F02 exige el emparejamiento dedicado, no copiar sesiones del PC1.

Mantener el coordinador SQLite único y probar su contrato autenticado antes de habilitar los adaptadores comunes. Revisar las autorizaciones de publicación/migraciones/despliegues en origen, las listas exactas y la misión de ensayo aprobada. La simulación de F01 incluida no equivale a haber instalado ni probado el PC1. El propietario decidirá otra autorización de producción tras estos bloqueos; esta misión no inicia la siguiente.

## Entrega técnica y alcance de verificación

El detalle de pruebas está en [TEST_EVIDENCE_MISSION_01.md](TEST_EVIDENCE_MISSION_01.md). El paquete publicable está en `packages/go-factory-f02-mission01-1.zip`, acompañado por su SHA-256. `PACKAGE-MANIFEST.json` contiene versión, protocolo y hash de cada archivo. No incluye configuración real, SQLite, claves DPAPI, sesiones ni journals. El ZIP contiene fuentes verificadas; no certifica una instalación operativa ni habilita producción.

Esta misión modifica exclusivamente `tools/go-codex-bridge/`. No requiere TypeScript móvil, bundle iOS, migraciones Supabase, despliegue Railway ni reinicios Metro. Los cambios de GO Espacios ya presentes en MAIN se conservan, sin modificarlos ni desplegarlos desde esta misión. No se realizan gastos de API ni acciones sobre Trello real.
