# GO/TESO — integración local del ejecutor PC2

> Documento histórico del checkpoint de 18-11-2026, conservado como evidencia.
> La recuperación e integración de 29-11-2026 y sus límites vigentes están en
> [MISSION_01_F02.md](MISSION_01_F02.md). Las referencias siguientes a «sin commit»
> o versiones antiguas describen aquel checkpoint, no el estado publicado actual.

Base publicada 77f0ec486d7fd7eb0ccb0ab120e1f004c68c5f00. El código permanece
sin commit ni push en codex/factory-pc2-local. Reutiliza FactoryReservation,
ReservationRuntime, la cola y las autorizaciones A–D existentes. La validación
actual utiliza SQLite temporal, Git local y ejecutores sustituidos.
La versión preparada se identifica como 2026-11-18-pc2-worker-1.

## Recuperación del trabajo anterior

Las ramas originales y sus archivos permanecen en el espacio original.
La copia inicial contiene los 12 archivos modificados, los cinco nuevos,
parches binarios, estado del índice y un manifiesto SHA-256 verificado.

    D:/GO-Codex-Agentes-Restaurados/RECUPERACION-fabrica-pc2-20261118T190955Z
    refs/recovery/factory-pc2-20261118T190955Z/factory-reservation-hardening
    refs/recovery/factory-pc2-20261118T190955Z/factory-reservation-integration

El commit d9d258e4fad261c21d4b40968e444adf921896b8 sigue en su rama y referencia
de recuperación. Sus comprobaciones útiles se incorporan al runtime existente.
factory_execution.py queda conservado en esa referencia. El código integrado
utiliza exclusivamente ReservationRuntime para reservar y verificar propiedad.

## Componentes implementados

factory_remote.py añade el transporte del PC2 al puente existente del PC1.
La ruta POST /remote/worker exige el proxy privado y propietario ya autorizados,
además de HMAC con clave específica de PC2, cuerpo canónico, nonce único y
marca de tiempo. Las solicitudes repetidas se rechazan en SQLite. Las claves
se leen de archivos DPAPI que deberán provisionarse con autorización.

factory_worker.py consulta al coordinador. Utiliza el Codex y Python locales,
la sesión Codex real y worktrees del repositorio GO existente. Conserva un
journal por entrega, eventos y parches. La tabla de transporte referencia los
trabajos originales del coordinador. PC2 carece de una cola de producción propia.

El arranque normal de Bridge entrega comando y prompt al transporte cuando
la reserva pertenece a PC2. El worker sustituye las rutas del worktree y salida
por rutas locales y conserva los argumentos de sandbox y permisos existentes.
La clasificación del resultado sigue en run_codex. La cuenta remota se obtiene
con las funciones existentes de codex_quota, identificada con HMAC y etiqueta
ofuscada. El propietario debe confirmar su vinculación por el flujo existente.

factory_process.py asigna el hijo suspendido a un Windows Job Object antes de
reanudarlo. El cierre del job termina sus descendientes. La prueba de parada
se emite después de consultar que el job está vacío. El PC1 emplea el mismo
supervisor para sus nuevas ejecuciones locales.

El coordinador conserva el resultado antes de importar el parche. Comprueba
base, generación, alcance, modos regulares, rutas y trabajo local concurrente.
Registra applying antes de aplicar. Ante recuperación contrasta el diff real
con el parche recibido. Los recibos y eventos repetidos son idempotentes.
Las publicaciones y Trello continúan por las autorizaciones originales del PC1.

## Pérdidas de comunicación y recuperación

El ejecutor deja de iniciar trabajo sin permiso vigente. Una pérdida de red
detiene el árbol de procesos y conserva worktree, journal y registros locales.
El coordinador conserva su reserva. Recuperar conectividad por sí solo no
habilita producción. Un reinicio de worker con trabajo anterior impide adoptar
la ejecución. El marcador worker-active.json requiere revisión local explícita.

Una entrega terminada con evidencia tree_empty puede reenviarse mediante
--recover-delivery RUTA_DE_LA_ENTREGA. Se reenvían los mismos números de secuencia
y resultado, sin ejecutar Codex. Una entrega starting/running o una parada sin
prueba necesita intervención y comprobación local. No se infiere su finalización
por ausencia del PID padre. La reanudación automática de sesiones Codex remotas
tras agotar cuota queda bloqueada y exige revisar la sesión conservada.

El coordinador único sigue dependiendo del PC1. Si PC1 o su almacenamiento
fallan, PC2 queda bloqueado. Este diseño carece de conmutación automática a PC2.
Resolver esa dependencia requeriría infraestructura y autorización adicionales.

## Emparejamiento y aplicación pendientes de autorización

Esta intervención no genera claves reales ni aplica configuración. Se requiere
provisionar una misma clave aleatoria dedicada de al menos 32 bytes, protegida
con DPAPI de cada usuario en cada equipo, por un procedimiento seguro autorizado.
La clave de PC1 debe quedar en su directorio privado del puente. El worker
recibe únicamente su clave específica. Se conservan las claves del coordinador,
OAuth y autorizaciones en PC1.

Configuración pública propuesta del coordinador, con rutas reales verificadas

    "dual_factory": {
      "role": "coordinator",
      "team": "PC1",
      "coordinator_hostname": "HOSTNAME_REAL_PC1",
      "worker": {"key_file": "RUTA_PRIVADA_PC1/factory-worker-PC2.dpapi"}
    }

Configuración pública propuesta del lanzador PC2

    "python_executable": "RUTA_PYTHON_EXISTENTE",
    "codex_executable": "RUTA_CODEX_EXISTENTE",
    "dual_factory": {
      "role": "worker",
      "team": "PC2",
      "coordinator_url": "https://desktop-ces4ucf.tail3b13cd.ts.net/remote/",
      "worker": {
        "key_file": "RUTA_PRIVADA_PC2/factory-worker-PC2.dpapi",
        "repository": "RUTA_REPOSITORIO_GO_EXISTENTE",
        "workspace_root": "RUTA_PRIVADA_WORKTREES_PC2",
        "prepare_dependencies": false
      }
    }

La acción explícita Ejecutor del lanzador inicia ese worker cuando el propietario
lo autorice. Abrir con role=controller sigue reutilizando el panel único del PC1.
Para tareas que requieran dependencias privadas hay que autorizar y preparar
esa recuperación. prepare_dependencies=true reutiliza WheelEffects._dependencies,
con sandbox, caché privada y lockfile existentes. No se ejecuta en esta intervención.
La revisión de sintaxis del lanzador está disponible. Sus pruebas ejecutables
pueden quedar bloqueadas por ExecutionPolicy y necesitan un procedimiento
aprobado de ejecución. La política del equipo permanece fuera de esta entrega.

## Estado heredado del PC1

El diagnóstico anterior observó FACTORY_METRO_UNVERIFIED, dos preguntas en espera
y estas publicaciones en fase B con comentario y movimiento pendientes

- 6afc7bac7de78d0ec81d80f5, d96f427f3ed91bd3aad85210a033deebc9128889.
- 6af5699185fe832fd5a3beb8, 424883ef0e08680e19e14c36f97d552d27ff81eb.

Esas observaciones proceden del diagnóstico anterior. La intervención actual
carece de lecturas o escrituras en el puente y checkpoint reales del PC1.
El checkpoint 348 y sus efectos deben ser revisados allí antes de desplegar.
Las ejecuciones anteriores que carezcan de evidencia del nuevo supervisor
permanecen bloqueadas. Conservar sus recibos y verificar efectos antes de reintentar.
El informe local opcional abre SQLite con mode=ro y query_only

    python -B factory_recovery_report.py RUTA_REAL/estado/coordinador.sqlite3

Quedan pendientes revisión del código, autorización de commit/push, emparejamiento,
aplicación en los dos equipos y verificación real de exclusión y supervisión.
Cualquier activación productiva necesita autorización expresa independiente.
