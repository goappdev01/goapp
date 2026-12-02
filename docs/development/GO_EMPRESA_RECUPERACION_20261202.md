# GO Empresa: recuperación central sin ventanas globales

Fecha: 2026-12-02. Base: `3e4c360504ac526aa51cae05f56b4ae3740d02d5`.

## Causa y alcance

El proveedor `OwnerBusinessDemoProvider`, montado sobre toda la navegación, conectaba `onRecoveryNotice` directamente con `Alert.alert("Recuperación de empresas", ...)`. El motor consideraba avisos las diferencias con históricos locales, las copias anteriores y las referencias locales sin documento, aunque la empresa central fuese válida. `prepare()` se comparte durante la vida del adaptador, pero sus intentos fallidos y las nuevas instancias volvían a informar de diferencias y ausencias que no tenían recibo de revisión. Por eso el aviso podía aparecer fuera de Empresa. No se afirma que cada cambio de pantalla ejecutase la migración.

Se reutiliza el adaptador y la API existentes. La autoridad central se consulta primero. Se conservan sin modificación los originales y copias locales. Las versiones distintas reconocidas llevan un recibo local `:central-reviewed`, separado de los recibos de adopción; se compara el contenido exacto y no se usa el recibo como configuración. Una nueva versión local sigue siendo revisable. Los diagnósticos internos son códigos sin nombres, contenido empresarial, tokens ni documentos en logs.

Los errores reales de lectura quedan en el contexto de la cuenta y se muestran únicamente dentro de Empresa, con reintento de una sola ejecución concurrente. Se evita que un error del contexto empresarial derive en otro editor alternativo. No hay alertas globales de recuperación, incluida la navegación por Espacios. Se mantienen los controles de propietario, estado de aplicación y conflictos de revisión.

Una referencia central sin documento ahora falla sin fabricar una configuración vacía. La creación explícita por nombre se ha ajustado para confirmar primero el documento: el nombre preinsertado en el borrador podía convertir su primer guardado en un no-op y publicar solo la referencia. No se crean sustitutos de referencias históricas ausentes.

## Evidencia técnica

- 20 pruebas del adaptador central: dos clientes independientes, apertura en frío, ocho pasos, plano/dimensiones/modo/identificadores, capacidades y zonas, catálogo/productos, rechazo de sobrescrituras, pérdida de conexión, recuperación de copias, conflictos históricos reconocidos, legacy ausente, documento central ausente e históricos ilegibles.
- 24 pruebas dirigidas del proveedor: contextos visuales, revalidación/revocación, cambio de cuenta, ubicación nativa, retorno del asistente, ausencia de alertas, ausencia de reejecución al navegar y reintento concurrente único. Fixture React corregido para vincular cada setter al estado de su componente.
- 3 pruebas de la pantalla empresarial: recorridos de configuración y reservas, iPad y aviso contextual sin editor alternativo.
- 2 pruebas existentes SQL/HTTP: PostgreSQL aislado, RLS de propietario, JWT, identidad, revisión CAS, revocación y accesos rechazados. La prueba persistente de productos reinicia una base PGlite aislada en disco; no se presenta como inspección de Supabase de producción.
- TypeScript móvil y `git diff --check` correctos.
- API publicada: `/api/healthz` HTTP 200 y documento empresarial sin autenticación HTTP 401. No se efectuaron escrituras de prueba sobre empresas alojadas.

Seis comprobaciones antiguas fallan también contra la base anterior, comprobado con un adaptador de lectura de los archivos originales, sin sustituir el worktree: tres aserciones textuales obsoletas de formulario, una de Landing y dos fixtures del asistente sin el motor de tema actual. No se han alterado esos comportamientos ni se declara verde la batería general. Informes dirigidos y comparación de base conservados en TEMP de PC2.

## Publicación y comprobación pendiente

Cambio exclusivamente móvil, sin migración, cambio de permisos, modificación de reservas ni despliegue de backend requerido. Publicar por fast-forward de MAIN y actualizar solo el checkout que sirve Metro PC2 8088, conservando configuración de entorno y archivos generados. Verificar manifiesto, bundle iOS y fuentes efectivamente servidas contra el commit publicado.

No hay conector Supabase/Railway ni sesión API de propietario disponible para esta ejecución. Quedan pendientes la inspección autenticada de los documentos actualmente alojados y la comparación física entre iPhone y tablet. No se afirma recuperación de documentos ausentes ni integridad integral de producción sin esa evidencia.

QA propietario en `exp://100.88.150.79:8088`: recargar ambos dispositivos con la misma cuenta; comprobar empresas existentes y sus datos; abrir Empresa y Espacios, salir, regresar y reabrir GO. Confirmar que no hay ventanas técnicas. Si existe un problema real de sincronización, comprobar el mensaje dentro de Empresa y su reintento. No borrar datos ni reinstalar. PC1, 8089, Espacios, pilotos, Tailscale y fábricas se preservan.
