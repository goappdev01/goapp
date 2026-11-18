# Entrega local: empresas por país y actividad

Estado: avance conservado; incorporación de estadísticas oficiales bloqueada por la infraestructura de consulta. Publicación pendiente de aprobación del propietario. No hay cifras oficiales nuevas precargadas y no corresponde pasar de CONFLICTOS a COLA por esta ejecución.

## Recorrido y comportamiento comprobado

Entrada normal: selector de contexto «ADMIN» → GoAdminDashboard → «GO Proyecciones» → «Proyección de ingresos GO» → FinancialPlanScreen → FinancialSimpleDemoTable → almacenamiento local por usuario.

Antes de modificar el comportamiento se ejecutaron las pruebas del flujo con el cargador de modelos corregido para Windows. Se reprodujo la precarga ficticia de 46.086 peluquerías en España, con 5 % de captación y cuota hipotética de 29 €. No era una estadística oficial ni una recuperación de datos históricos.

El parche deja desconocidas las 100 combinaciones iniciales. Conserva los valores de captación y cuota como hipótesis editables. El registro sintético de documentos antiguos se conserva íntegro, pero no se usa como cantidad observada. Las cifras manuales guardadas, las actividades añadidas, selecciones, escenarios, excepciones anuales, costes y monedas se conservan. Introducir expresamente el mismo número que el ejemplo anterior genera una entrada manual sin verificar.

La pantalla muestra para la combinación activa la cantidad base y su procedencia: entrada manual con fecha de guardado, o fuente, URL, año estadístico, fecha de consulta y notas de cobertura existentes. Las cifras desconocidas siguen siendo «Sin dato»; no se transforman en cero. No se ha incorporado ninguna fuente como verificada sin una respuesta estadística comprobada.

## Configuración realmente disponible en el código

`data/financialRevenueCalculator.ts` define veinte países: AE, AU, BE, BR, CA, CH, CN, CO, DE, ES, FR, GB, IN, IT, JP, KR, MX, NL, PL y US.

Las cinco actividades iniciales son «GO Peluquerías», «GO Restaurantes», «GO Imprimir», «GO Uñas» y «GO Encargos supermercado». Inicialmente se seleccionan España y GO Peluquerías. Los documentos de cada usuario pueden contener otras selecciones y actividades; se conservan por el flujo existente. No se accedió al almacenamiento privado de un iPhone ni se buscaron archivos históricos. «Agencias inmobiliarias» no forma parte del catálogo inicial y no se añadió automáticamente.

## Evidencia del bloqueo de fuentes (18/11/2026)

Se intentó un GET público mediante `fetch` de Node a:

`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/sbs_ovw_act?lang=EN&freq=A&indic_sbs=ENT_NR&geo=ES&nace_r2=S9602`

Resultado: `TypeError: fetch failed`, causa `EACCES`. El selector NACE de esta petición era un candidato; no se ha podido validar su disponibilidad en el dataset.

Se comprobaron también la API, la tabla indicada y el INE con los comandos siguientes:

```powershell
curl.exe --connect-timeout 10 --max-time 25 -I "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/sbs_ovw_act?lang=EN&freq=A&indic_sbs=ENT_NR&geo=ES&nace_r2=S9602"
Invoke-WebRequest -Uri 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/sbs_ovw_act?lang=EN&freq=A&indic_sbs=ENT_NR&geo=ES&nace_r2=S9602' -TimeoutSec 25 -UseBasicParsing
curl.exe --connect-timeout 10 --max-time 20 -I "https://ec.europa.eu/eurostat/databrowser/view/sbs_ovw_act/default/table?category=bsd.sbs.sbs_ovw&lang=en"
curl.exe --connect-timeout 10 --max-time 20 -I "https://www.ine.es/dyngs/INEbase/operacion.htm?c=Estadistica_C&cid=1254736160707&idp=1254735576550&menu=ultiDatos"
```

Las peticiones con curl recibieron `HTTP/1.1 403 Forbidden` y `x-proxy-error: blocked-by-allowlist`, con código de salida 56. PowerShell recibió rechazo 403 del túnel. No se modificó el proxy ni se intentó ampliar permisos.

No se pudo verificar la granularidad NACE disponible, cobertura territorial, indicador, observaciones, estados de confidencialidad o último año por combinación. Este rechazo no demuestra que Eurostat carezca de esos datos.

Para terminar se necesita una respuesta/exportación oficial verificable accesible al coordinador o a este entorno, y las combinaciones realmente seleccionadas en el documento objetivo si difieren del catálogo inicial. Alternativamente, el propietario puede autorizar expresamente la entrega con alcance reducido y sin precarga oficial.

Al reanudar: usar solo número de empresas ENT_NR, frecuencia anual y último año disponible por combinación. Comprobar los códigos antes de almacenar: 96.02 incluye belleza y no acredita peluquerías exclusivas ni uñas; 18.1 incluye impresión y servicios relacionados (18.12 exige comprobar su desglose y alcance); restaurantes requieren 56.1/56.10. Si existe una actividad inmobiliaria añadida, exige 68.31, nunca la sección 68/L. No asignar a España las 1.830 empresas de restaurantes de Murcia, ni a agencias 68.31 las 215.591 empresas del agregado inmobiliario español. No se precargó ninguno de estos ejemplos.

## Verificaciones locales observadas

Desde `artifacts/go-app-mobile`:

```powershell
node --test tests/financial-demo.test.mjs tests/financial-simple-demo.test.mjs tests/financial-calculator.test.mjs tests/financial-projections.test.mjs tests/financial-presentation.test.mjs tests/business-access.test.mjs tests/business-booking-source.test.mjs tests/business-calendar-work-hours.test.mjs
pnpm exec tsc -p tsconfig.json --noEmit --incremental false
```

Resultado: 87 pruebas aprobadas, ninguna fallida ni omitida; TypeScript terminó con código 0. Las pruebas ejercitan componentes y manejadores con medios locales; no acreditan una comprobación física en iPhone.

La primera ejecución financiera falló porque esbuild intentaba leer directorios antecesores fuera de los permisos del espacio de trabajo. Se sustituyó ese arranque de pruebas por un cargador TypeScript de los mismos esquemas, Zod y motor reales, sin generar archivos ni ampliar permisos. También se encontró antes del cambio funcional una aserción estructural obsoleta que exigía dos ubicaciones de gestión de contexto y un encabezado idéntico a `companyButton`. Ahora verifica que la gestión sigue accesible en contenido desplazable y que no se añade al encabezado; las pruebas de navegación y configuración pasan. No se modificó ese flujo de producto.

No se ejecutaron commits, merges, push, despliegues, migraciones, escrituras en Trello ni sincronización Metro. Esas fases corresponden al coordinador y no constituyen el bloqueo descrito aquí.

## Validación personal pendiente en iPhone

1. En GO, con una cuenta autorizada, elegir «ADMIN» en el selector de contexto y pulsar «GO Proyecciones». Debe abrirse «Proyección de ingresos GO».
2. Anotar las selecciones y cifras manuales que ya estén guardadas. Comprobar que siguen presentes. Si España/GO Peluquerías conserva únicamente el antiguo ejemplo ficticio, debe verse «Sin dato» en «Empresas existentes», conservando captación y cuota.
3. Pulsar «Nueva actividad», introducir un nombre de prueba reconocible y pulsar «GUARDAR ACTIVIDAD». En «Países incluidos», pulsar «Limpiar», marcar «España» y pulsar «Listo». La nueva combinación debe mostrar «Sin dato» y explicar que se permite la entrada manual sin verificar.
4. En esa combinación de prueba, escribir «1.000» en «Empresas existentes», «1» en «Captación (%)» y «10» en «Cuota mensual (€)». Pulsar «CALCULAR». Deben verse 10 empresas captadas, 100 € mensuales, 1.200 € anuales y «Entrada manual · sin verificar» con fecha de guardado.
5. Girar el iPhone a horizontal y volver a vertical. Desplazar resultados y controles: procedencia, selectores y «CALCULAR» deben seguir accesibles.
6. Salir con «Volver al paso anterior» y volver a «GO Proyecciones». Cerrar y abrir GO con la misma cuenta, entrar por la misma ruta y comprobar que la actividad y sus entradas de prueba persisten.
7. En la combinación de prueba pulsar «LIMPIAR». Deben conservarse las 1.000 empresas base y quedar captación, cuota e ingresos a cero. Volver a las selecciones anotadas sin modificar sus cifras.
