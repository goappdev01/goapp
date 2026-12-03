# Agente local GO Imprimir (Windows)

Continuación vigente: [instalador web y agente DEMO](../../docs/GO_IMPRIMIR_INSTALADOR_DEMO.md). El canal instalado permite preparar impresión directa únicamente de tres contenidos ficticios de GO, con selección y consentimiento profesional. **Salida de papel y reinicio completo de Windows pendientes de validación física.** Los documentos de clientes siguen bloqueados. Las instrucciones siguientes conservan el adaptador anterior y su circuito de configuración avanzada; no son necesarias para instalar el nuevo agente desde GO.

## Compilar y comprobar

Desde la raíz del worktree:

```powershell
node artifacts/go-print-agent/build.mjs
node node_modules/typescript/bin/tsc -p artifacts/go-print-agent/tsconfig.json --noEmit
node --test artifacts/api-server/tests/go-print-dispatch.test.mjs
node --test artifacts/api-server/tests/go-print-devices.test.mjs
```

La detección siguiente es de solo lectura. Debe repetirse en el ordenador de la imprenta:

```powershell
node artifacts/go-print-agent/dist/agent.mjs --discover
```

## Asociación y transporte

El propietario autorizado crea una credencial del negocio desde Configuración → Impresoras → Asociar agente. El servidor conserva solo su hash. La credencial se muestra una sola vez; debe guardarse fuera de repositorios y de directorios compartidos. Una cola declarada por el navegador sigue **sin confirmar** hasta recibir un informe del agente. El adaptador Windows descubre colas y valida cada perfil con el controlador antes de informar capacidades. No infiere combinaciones técnicas mediante un producto cartesiano.

El agente solo inicia conexiones salientes autenticadas al servidor. No abre un puerto ni una interfaz de administración. El transporte de documentos Windows exige HTTPS; el canal de configuración sin documentos y la simulación admiten HTTP únicamente sobre loopback. Cada trabajo tiene negocio, agente, documento, hash, parámetros, caducidad y una concesión exclusiva. La API no entrega un documento a otro agente, negocio o trabajo.

Un archivo `config.private.json` para **simulación**, creado a partir de los datos realmente asociados, utiliza esta estructura (los marcadores no son credenciales válidas):

```json
{
  "origin": "http://127.0.0.1:5190",
  "business": "UUID_DEL_NEGOCIO",
  "id": "UUID_DEL_AGENTE",
  "token": "CREDENCIAL_PRIVADA",
  "mode": "simulated",
  "journal_directory": "RUTA_PRIVADA_ABSOLUTA",
  "printers": []
}
```

`printers` debe contener los registros de impresoras simuladas guardados para ese mismo agente; no se inventan IDs, colas ni capacidades de máquinas reales. El comando es:

```powershell
node artifacts/go-print-agent/dist/agent.mjs --config RUTA_ABSOLUTA_AL_CONFIG_PRIVADO --once
```

Sin `--once`, mantiene el ciclo. La demo web integra su propio agente simulado y no exige preparar este archivo manualmente.

## Windows: configuración universal sin impresión física

Desde Empresa → Configuración → Impresoras, crear la credencial Windows y guardar su configuración privada. Abrir el panel desde el propio PC para que una demo HTTP use su dirección loopback; un servidor remoto debe utilizar HTTPS. El archivo descargado utiliza `origin`, `business`, `id`, `token`, `mode: "windows"` y `journal_directory`; no requiere nombres de impresora escritos en código.

```powershell
node artifacts/go-print-agent/dist/agent.mjs --config RUTA_ABSOLUTA_AL_CONFIG_PRIVADO
```

En Windows esta CLI ejecuta **solo detección y comprobación de PrintTicket**, cada diez segundos. Publica colas, conexiones, tamaños con dimensiones, colores, orientación, doble cara, medios, bandejas y estado comunicado. Recupera asociaciones, perfiles y materiales guardados por el empresario. No solicita `/next`, no descarga documentos y no llama a `spool`. `Ctrl+C` la detiene.

El profesional asocia una cola detectada, nombra sus formatos, relaciona sus papeles con los medios comunicados y declara el papel cargado por bandeja. No hay un máximo fijo de tres bandejas (límite de protección: 200). Las preferencias no son pruebas de capacidad: se invalidan al editar, se contrastan con inventario y cada combinación debe superar `MergeAndValidatePrintTicket`. Un cambio de tamaño/orientación/volteo/material/bandeja por el controlador se rechaza; no se imprime con una alternativa silenciosa.

Los bins conservan identificadores de Print Schema, incluidas opciones de fabricante. Si no hay bins, no se promete selección automática. `Probar impresora` comprueba parámetros sin imprimir y guarda el resultado. La prueba física requiere confirmación explícita y en esta versión devuelve bloqueo por falta de renderizador y documento autorizado.

Ejecutar como proceso de usuario, **no como servicio Windows**: System.Printing no está soportado por Microsoft dentro de un servicio. Los gramajes necesitan una asociación específica del controlador/fabricante; el adaptador actual los bloquea aunque el empresario declare el papel en una bandeja.

## Seguridad, duplicados y estados

- El diario crea el registro con exclusión atómica y sincronización antes del envío. Una concesión recibida se conserva en un buzón local privado hasta notificar el resultado. No almacena los documentos en el diario.
- Reintentar una notificación consulta el mismo trabajo de cola; no descarga ni envía otra copia. Un reinicio con un resultado incierto exige revisión. No hay reintento físico automático ni botón para saltarse esta protección.
- Estados: pendiente → enviado a cola → procesando → completado por la cola, error o resultado incierto. Aceptación en cola no significa impresión física completada. La desaparición de un trabajo de Windows tampoco demuestra que haya terminado.
- El contenido se recibe con límite, se comprueba su hash y se libera del búfer. Un futuro conversor solo puede escribir en el directorio privado de ese trabajo; la limpieza se ejecuta incluso si falla su cierre.
- `simulation_fixture` solo puede llegar a un adaptador simulado. El adaptador Windows exige autorización física explícita y documento validado; la CLI actual mantiene esa vía bloqueada.

## Pendiente antes de activar Windows

1. Analizador real de seguridad y metadatos verificados, o una política de autorización de fixtures físicos separada y expresamente aprobada. La autorización ficticia de esta demo **no** habilita hardware.
2. Conversor local PDF/JPEG/PNG → XPS de confianza, con versión, licencia, aislamiento, límites y eliminación de auxiliares revisados. La interfaz `TrustedDocumentRenderer` está preparada; no se ha incorporado un conversor ficticio.
3. Detectar los controladores instalados de las máquinas de la imprenta y validar físicamente sus tamaños, color, orientación, ambos bordes de volteo, bandejas, medios y copias. Los tamaños ya se obtienen con dimensiones del controlador; no se presume que medio folio sea A5.
4. Asociaciones confirmadas para tamaños personalizados, papeles, gramajes y características específicas de fabricante. Un gramaje o tamaño sin asociación válida se bloquea.
5. Instalación, protección de credenciales/directorios, canal HTTPS y comprobación presencial de estados y salida física, con autorización específica de impresión.

La API de cola y PrintTicket se apoya en documentación oficial de Microsoft: [validación de PrintTicket](https://learn.microsoft.com/en-us/dotnet/api/system.printing.printqueue.mergeandvalidateprintticket?view=windowsdesktop-10.0), [AddJob con XPS y ticket](https://learn.microsoft.com/en-us/dotnet/api/system.printing.printqueue.addjob?view=netframework-4.8.1) y [estados de trabajo](https://learn.microsoft.com/en-us/dotnet/api/system.printing.printsystemjobinfo.jobstatus?view=windowsdesktop-10.0).
