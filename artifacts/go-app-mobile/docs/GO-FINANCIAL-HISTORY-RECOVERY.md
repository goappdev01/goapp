# Recuperación histórica de la calculadora GO — revisión local, 17/11/2026

**Recuperados: 0 de los 58 registros documentados. Ausentes: 58.** No se ha incorporado ningún censo, estimación ni cifra nueva. Los 100 pares iniciales (20 países × 5 actividades) quedan «Sin dato» mientras no exista una referencia recuperable o un ajuste personal. Los datos de las pruebas son exclusivamente sintéticos y no forman parte del catálogo de la aplicación.

Base de trabajo: `1a9194d23d0148f8f3c48b948e1488f7284e4793`, coincidente con `origin/main` local y con MAIN anunciado por el remoto durante la auditoría. Árbol inicial sin cambios. Se conserva la implementación publicada en `941bccac`, junto con las correcciones posteriores `b6644162` y `302aa982`: nombres completos, cinco actividades originales, selección múltiple, actividades personales, resultados y redondeo existentes, controles compactos, teclado, giro y navegación financiera.

## Evidencia de búsqueda

Se ejecutaron `git log --all`, búsquedas por contenido con `git log -S`, historial con `--find-renames`/archivos eliminados, `git branch -a -vv`, `git for-each-ref`, `git reflog --all`, `git stash list`, `git rev-list --objects --all --reflog`, `git fsck --full --no-reflogs --unreachable`, `git cat-file --batch-all-objects`/`--batch` y `git ls-remote --heads --tags origin` en lectura. No se hizo fetch, checkout, commit, merge ni push.

La herramienta reproducible `scripts/audit-financial-history.mjs`, ejecutada desde la raíz del repositorio, inspeccionó:

- 22.425 objetos Git y 442 commits disponibles; 440 alcanzables por referencias/reflogs, más dos commits fuera de ellos.
- 278 referencias locales/remotas; ningún stash. Los 28 destinos anunciados por `ls-remote` (incluidos tag y destino del tag) estaban ya disponibles en la base local de objetos.
- 990 árboles raíz, incluidos árboles desconectados sin commit. Se reconstruyen rutas también desde ellos, sin depender del nombre actual del archivo.
- 4.538 blobs con extensiones de texto del proyecto, incluidos archivos históricos, borrados/renombrados, documentación, parches, seeds, fixtures, tests, JSON/CSV, SQL/migraciones, ejemplos, comentarios y bundles históricos de validación.
- Cinco versiones de documentación con menciones a los 58 registros; 18 blobs con variantes de 46.086; 213 con campos de mercados; 1.161 con variantes de las actividades; 302 con nombres/variantes de países y números. Son coincidencias de búsqueda, no registros estadísticos.

Se buscaron `RESTAURANTES`/`restaurants`, `PELUQUERÍAS`/`peluquerias`/`hairdress`/`barber`/`coiffeur`/`friseur`, `IMPRENTAS`/`IMPRESIÓN`/`imprimir`/`printing`/`printshop`, además de los identificadores históricos GO, Uñas y Encargos supermercado. Las búsquedas incluyen normalización de tildes, nombres de países en español/inglés y variantes como Espagne/Deutschland, cantidades, años y campos de procedencia.

También se inventariaron las rutas de CSV/TSV/XLS/XLSX/ODS/PDF/ZIP/SQLite/DB en el historial alcanzable: la única tabla financiera fue la plantilla CSV vacía. Los DB identificados por ruta pertenecen a perfiles del navegador de antiguas validaciones; sus contenidos privados no se inspeccionaron. Se excluyeron herramientas/coordinador/puente, credenciales, secretos, sesiones, variables de entorno, node_modules y perfiles privados. No se leyeron archivos de otras carpetas ni de otros worktrees. No se consultaron proveedores de investigación ni se consumieron créditos externos.

| Evidencia | Commit / fecha original | Ruta / resultado |
|---|---|---|
| Mención a 58 cantidades importadas y 42 mercados ausentes entre los 100 pares; 20 cifras de Peluquerías marcadas CONFLICTO | `5183dae3`, 28/10/2026, 17:30:55 +01:00 | `docs/GO_PLAN_FINANCIERO_V1.md`. Remite al documento privado del servidor local; no enumera cantidades, fuentes ni años por país. |
| Contratos de mercados e importación, sin estadísticas reales | `6cdc81aa`, 28/10/2026, 09:48:39 +01:00 | `lib/api-zod/src/financial-*`, `docs/templates/go-finance-market-v1.json` (`rows: []`) y `.csv` (solo cabecera); tests marcados SYNTHETIC. |
| Primera DEMO con cantidades generadas aritméticamente | `7aaa2555`, 15/11/2026 | `artifacts/go-app-mobile/data/financialDemo.ts`: `1000 + countryIndex * 100 + activityIndex * 200`, declaradas ficticias. Se excluyen. |
| Ejemplo de 46.086 para España/Peluquerías | `3465978f`, 17/11/2026, 06:05:44 +01:00; conservado en `941bccac`, 11:07:05 +01:00 | Misma ruta. `go_demo_synthetic`, «Ejemplo ficticio». No es censo ni cifra histórica recuperada. |
| Revisión previa que ya informa de la ausencia de cantidades en Git | `941bccac`, 17/11/2026 | `docs/GO_PLAN_FINANCIERO_V1.md`. Se contrastó con los objetos disponibles, sin dar esa conclusión por supuesta. |
| Documentación borrada y parche de integración conservados como blobs | `71faca8c0e892d5bbee6a8d113008fb63a69696e` y `5bccd60fdba572edf8f0ad7f5572255abae6ac21` | `docs/GO_ADMIN_FINANZAS_INTEGRACION_MAIN.md` y `docs/patches/GO_ADMIN_FINANZAS_MAIN_f90.patch`. No contienen el catálogo. El documento indica originales privados fuera de Git. |

La documentación borrada sitúa originales de recuperación en `C:/Users/Usuario/Documents/Codex/2026-09-29/hol/go-recovery/go-admin-finance-20261028`, fuera de esta carpeta asignada. **No se ha accedido a esa ubicación ni se afirma que contenga las 58 cifras.** Lo que falta para completar la recuperación es una exportación original revisada del documento financiero privado (o su archivo de importación/snapshot), con mercados, actividades, países y fuentes: cantidad original, unidad, año, organismo/URL, fecha y estado de verificación cuando existan. El coordinador puede aportar esa copia dentro del alcance; no se necesita investigar cifras nuevas.

## Parche local

`CALCULATOR_HISTORICAL_MARKETS` queda explícitamente vacío. La misma resolución de referencias utiliza los mercados/fuentes ya presentes en un documento, preserva su año, fecha, estado y procedencia, y permite incorporar únicamente registros originales con evidencia. Cambiar país/actividad carga su valor efectivo automáticamente. La pantalla muestra «Referencia histórica: Sin dato» cuando no existe referencia.

Los ajustes se guardan en el campo existente `assumptions.marketCompanies`, por país/actividad/escenario, dentro del mismo documento local asociado al usuario. No se modifica el contrato, el backend ni el almacenamiento remoto. El ajuste prevalece en el campo visible y en el motor compartido, incluido cero. No cambia `markets` ni `sources`; «Restablecer referencia histórica» recupera el valor base y «Restablecer Sin dato» retira un ajuste sin referencia. No se duplica la base histórica por escenario.

Al leer el formato local v1 anterior, las entradas `go_demo_local` se trasladan una sola vez a la hipótesis REAL, conservando otras hipótesis personales existentes y actividades personalizadas. Los registros conocidos `go_demo_synthetic` se retiran como referencias ficticias. Una entrada que el usuario guardó manualmente se conserva incluso si vale 46.086. El documento normalizado se guarda automáticamente a través de la cola local existente. Si el código antiguo ya sobrescribió una procedencia original con `go_demo_local`, no se reconstruye esa procedencia por suposición: hará falta la copia original.

«CALCULAR» utiliza el valor efectivo mostrado y rechaza un borrador numérico inválido o una cantidad borrada hasta corregirla o restablecerla. «LIMPIAR» pone captación y cuota del par activo en cero y conserva el ajuste de empresas, las referencias, otros pares/escenarios y actividades personales. Los campos se actualizan también si tenían el foco del teclado. Un callback tardío del teclado conserva el país/actividad que lo originó. El índice de referencias se construye una sola vez por cálculo para conservar el recorrido lineal de los datos base.

## Verificación ejecutada

Antes de editar la funcionalidad se reprodujo el comportamiento anterior con las seis pruebas de DEMO: precarga ficticia de 46.086 y edición del mercado base. Esbuild falló inicialmente por intentar recorrer un directorio ancestro fuera del workspace. Se sustituyó su uso en las suites dirigidas por `tests/helpers/financial-model.mjs`, que transpila y ejecuta los módulos TypeScript reales del contrato usando las dependencias locales. No se alteraron permisos ni configuración del producto. También se actualizó el adaptador de teclado de ADMIN y dos expectativas antiguas de disposición del control de empresa; el código de ADMIN/Empresa permanece intacto.

Desde `artifacts/go-app-mobile`:

```text
node --test --test-concurrency=1 --test-reporter=spec tests/financial-history-recovery.test.mjs tests/financial-demo.test.mjs tests/financial-simple-demo.test.mjs tests/financial-calculator.test.mjs tests/financial-projections.test.mjs tests/financial-presentation.test.mjs tests/financial-navigation-rail.test.mjs tests/admin-overview-financial.test.mjs tests/business-access.test.mjs tests/business-booking-source.test.mjs tests/business-calendar-work-hours.test.mjs
```

Resultado: **109 aprobadas, cero fallos y cero omitidas**. Incluyen las once nuevas pruebas de recuperación/separación y los tres archivos de negocio pedidos. La precarga de 60 pares en el fixture prueba el mecanismo con datos **SYNTHETIC TEST ONLY**; no acredita recuperar ninguno de los 58 originales. Se comprueban persistencia tras cargar un módulo nuevo, aislamiento por usuario/escenario, guardados en vuelo, fallos de almacenamiento/reintento, conservación de actividades, restauración, cálculo, rechazo de borradores inválidos, limpieza desde su botón real, selectores, nombres, teclado, totales, giro y entrada normal ADMIN → GO Proyecciones.

Desde la raíz:

```text
node node_modules/typescript/bin/tsc -p artifacts/go-app-mobile/tsconfig.json --noEmit --incremental false
git diff --check
```

Ambos correctos. Las comprobaciones de componentes usan adaptadores locales; no sustituyen la validación física en iPhone. No se afirma verificación de Metro, publicación, GitHub ni Trello: esas fases corresponden al coordinador. No se tocaron infraestructura, Supabase, Railway, fábrica, puente, Tailscale, Metro ni permisos.

## Validación personal pendiente en iPhone

1. **Entrada y datos ausentes.** En GO entra en «ADMIN» con tu cuenta autorizada. En «MÓDULOS» pulsa «GO Proyecciones»: debe abrir «Proyección de ingresos GO». En «Países incluidos» deja España y en «Actividades incluidas» deja «GO Restaurantes»; pulsa «Listo» al cerrar cada selector. Si nunca guardaste una cantidad personal para ese par, «Empresas existentes» y «Referencia histórica» deben indicar «Sin dato».
2. **Ajuste y cálculo.** En esa combinación introduce 60.000 en «Empresas existentes», 5 en «Captación (%)» y 100 en «Cuota mensual (€)». Debe aparecer «Ajuste personal · solo este escenario», manteniendo la referencia en «Sin dato». Pulsa «CALCULAR»: la combinación debe mostrar 3.000 empresas captadas, 300.000 € mensuales y 3.600.000 € anuales.
3. **Persistencia y separación.** Sal con «Volver al paso anterior» y vuelve por «GO Proyecciones». Los tres valores deben conservarse. Cierra GO desde el selector de aplicaciones del iPhone y vuelve a abrirlo; recorre la misma entrada y comprueba que siguen guardados. Incluye Francia y «GO Peluquerías» en los selectores; usa «Editar país» y «Editar actividad» para abrir Francia/Peluquerías: debe mostrar sus propios datos. Regresa a España/Restaurantes; debe conservar 60.000, 5 y 100.
4. **Limpieza y restauración.** En España/Restaurantes pulsa «LIMPIAR»: captación y cuota deben pasar a cero y el resultado de esa combinación debe ser cero; «Empresas existentes» debe seguir en 60.000. Pulsa «Restablecer Sin dato»: debe retirarse ese ajuste y reaparecer «Sin dato» en el campo de empresas. Los demás pares deben conservar sus datos.
5. **Actividad y ergonomía.** Pulsa «Nueva actividad», escribe un nombre propio y pulsa «GUARDAR ACTIVIDAD». Introduce una cantidad personal, sal y vuelve: la actividad y su cantidad deben permanecer. Gira el iPhone a horizontal y de nuevo a vertical; deben seguir accesibles los selectores, resultados, «CALCULAR», «LIMPIAR» y la salida, incluso después de abrir/cerrar el teclado.
