# Metros DEV comunes — PC1, PC2 y publicaciones PC3

La confirmación del propietario del 04/12/2026 establece que la API, Supabase goapp y la clave publishable anteriores siguen siendo DEV. El nombre histórico del dominio no identifica por sí mismo el entorno; no se consulta el entorno de producción separado bajo control de Nelson.

## Contrato común

Se adapta `tools/metro-sync/sync.cjs`, no se crea otro sincronizador. `referenceBranch` debe ser `desarrollo`, `environment` debe ser `development` y cada rama local debe ser `desarrollo` o `codex/*` basada en ella. Se aceptan los puertos 8088, 8089 y 8090. `tracking` permite solo avance conservador; `development` conserva commits propios y bloquea divergencia; `published` exige una referencia `origin/codex/*` publicada y compatible con desarrollo. Ningún destino consulta MAIN.

El destino de API se lee de `EXPO_PUBLIC_API_URL` del proceso o de archivos locales ignorados de desarrollo; nunca se usa `.env.example` como configuración ejecutable. No se copian secretos del backend al cliente. La verificación compara fuentes del sourcemap con Git y el SHA de API configurada con la huella incluida en el JavaScript y en el proceso Metro. HTTP 200 y HEAD no bastan. Una API cambiada necesita reinicio explícito; no se mata automáticamente un proceso activo.

El arranque conserva el puerto explícito y elimina CI heredado para mantener el watcher. Node 22.14 no recibe opciones incompatibles. Dependencias nuevas, archivos locales, divergencia y procesos ocupando puertos bloquean la operación sin borrar trabajo.

## Adopción por PC2

Usar esta misma revisión publicada del sincronizador y los contratos de `build-info.cjs`; adaptar únicamente rutas, ramas locales e IP privada al ordenador. Restaurar solo la variable pública de API autorizada; la clave publishable permanece en el backend. No copiar los directorios privados, sesiones o configuración de PC1. Preparar destinos con `environment: development`, `referenceBranch: desarrollo` y `mode: development` para una rama auxiliar que contiene este parche pendiente de integración. Tras integrar la PR a desarrollo, puede utilizarse `tracking` para el checkout espejo.

PC1 mantiene el worktree de la demo Miguel como archivo de continuidad, intacto. Los nuevos Metros sirven checkouts DEV independientes. El 8090 se reserva como visor de código GO APP publicado para PC3; no activa GO Imprimir ni integra su PR documental. La rama publicada de acciones personales de PC3 ya está incorporada en desarrollo. Nuevas publicaciones específicas se seleccionarán tras comprobar compatibilidad y su origen GitHub, sin incorporar trabajo privado o no publicado.

## Seguridad y validación

Antes de cambiar código se verificaron las 92 partes del respaldo privado (1.820.760.282 bytes), los 59 archivos de modelos y lectura íntegra del TAR de originales. El bundle incremental conserva desarrollo y PR #72 sobre el bundle anterior. Copia remota privada y almacenamiento local del iPhone no se presentan como verificados por esta operación.

No se ejecuta SQL, se cambia esquema ni se requiere migración. No hay despliegue, consumo de reconstrucción, inferencia ni activación comercial. Las pruebas del sincronizador usan Git y HTTP aislados; la prueba física en iPhone se documenta por separado.
