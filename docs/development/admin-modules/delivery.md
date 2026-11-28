# Evidencias de entrega — ADMIN GO

Fecha: 28/11/2026. Base MAIN inspeccionada: `64ef315e6d4e2a26b518e375e60d24e4214ad3d1`.

## Código e inventario

Rama temporal `codex/admin-module-progress-20261128`. Catálogo único extraído sin alterar los 24 objetos previos, sus submódulos, descripciones, notas ni metadatos comerciales. Panel existente sustituido por su implementación con progreso, no por un panel paralelo. Solo se añaden destinos existentes que superaron la revisión de contexto/permisos; los restantes abren la información conservada.

Todos los porcentajes iniciales quedan pendientes. El 7% se utiliza exclusivamente en pruebas locales, nunca como avance inventado de Reservas. GO Espacios todavía no está presente en el MAIN inspeccionado; no se suplanta el desarrollo de PC1. Inventario completo y fuentes: `inventory.md` / `inventory.v1.json`.

## Supabase oficial

- Proyecto existente `goapp` / `xiyxziyjpgnqfecbhmqn`.
- Migración aplicada satisfactoriamente: `20261128202512_go_admin_module_progress_v1.sql`; versión contrastada con el historial oficial.
- Copia lógica previa acotada: `pre-migration-scope.json`. No es un volcado completo. Los objetos nuevos no existían; no se alteraron registros empresariales ni respaldos existentes.
- 24 módulos, RLS en ambas tablas; solo SELECT directo para authenticated, condicionado por membresía. Sin UPDATE directo ni DELETE del historial.
- Escritura real mediante el RPC oficial, con rol SQL `authenticated` y la membresía owner existente, seguida de COMMIT y lectura en otra petición: `the_go`, revisión 1, porcentaje null, base pending, cinco criterios pendientes, una revisión de historial. La evidencia identifica expresamente la ejecución técnica autorizada de Codex, sin atribuirla a una prueba móvil.
- Reintento con la misma referencia: devuelve revisión 1, historial sigue en una entrada. Referencia no secreta: `d1796098-210b-4d18-b0a7-10f9268c838d`.
- Sin identidad autenticada: cero filas visibles en progreso/historial; escritura y borrado directos denegados. No se modificaron membresías para probar revocaciones.
- Advisor de seguridad: ninguna incidencia que mencione objetos nuevos. Advisor de rendimiento: índice nuevo de updated_by aún sin uso; se conserva como índice de FK, no es fallo de acceso ni pérdida de datos. No se repararon avisos ajenos.

## Pruebas técnicas

31 pruebas dirigidas superadas: 27 móvil/contratos/React/navegación/regresión y 4 de backend/SQL. PostgreSQL local real comprueba 0/7/50/100/null, historial, concurrencia por revisión esperada, idempotencia, criterios y permisos/revocación. Los fixtures de cuentas pertenecen solo a la base efímera local.

TypeScript móvil completo y TypeScript de las rutas/dependencias afectadas superados. `git diff --check` superado. Export iOS de Expo generado: `entry-3a754469336d636b8c1ca692714513cb.hbc` (aprox. 2,4 MB). No se instalaron servicios ni cambiaron lockfiles. Se recuperaron únicamente dependencias exactas de pruebas ya declaradas, verificando integridad del registro npm.

Render real de React Native Web inspeccionado en Edge headless: ancho de contenido 390 px y 320 px, este último con texto ampliado al 140%; cero controles fuera de los 320 px. La longitud de los SVG medida por el navegador difiere de la fórmula en menos de 0,015 px (aproximación numérica del navegador). La captura usa datos de revisión y arco sintético de prueba, no acredita progreso productivo. La geometría también se prueba con anchos 270/288/343/398/720 y alturas variables.

## Verificación publicada

Se completará aquí la trazabilidad de commit MAIN, Railway y Metro 8088/8089 tras integrar el código probado. No se declara publicación antes de verificarla.

## Pendiente físico / límites

Prueba física y sesión JWT del propietario en iPhone/Android: apertura, edición, retorno, historial, texto ampliado, lateralidad y flotantes. Las comprobaciones SQL oficiales no equivalen a un inicio de sesión móvil ni las pruebas HTTP con transporte controlado a un usuario autenticado en producción.

Sin cambios en PC1, Tailscale, credenciales, permisos concedidos, módulos comerciales, presupuesto/configuración de GO IA ni fábrica. No se realizaron reservas ni inferencias pagadas. Trello solo se consultó; no se modificó. No se crearon recursos ni servicios de pago.
