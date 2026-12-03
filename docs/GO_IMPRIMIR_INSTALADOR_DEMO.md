# GO Imprimir — instalador web y agente Windows DEMO

20 de octubre de 2026. Rama `codex/go-imprimir-agent5`. Implementado; **aceptación física pendiente**. Sin commit, despliegue ni migración productiva. No realizar nuevos pilotos hasta superar instalación, hoja física, reinicio y segundo Windows limpio.

## Recorrido disponible

En el ordenador actual: `http://127.0.0.1:5190/imprimir/demo-gregorio/panel` → Acceso → Configuración → Impresoras → **Descargar agente local**. Abrir el EXE recién descargado, pulsar **Instalar y vincular** y mantener **Iniciar al entrar en Windows**. No requiere Node instalado, comandos, puertos manuales ni pendrive.

GO muestra automáticamente el ordenador y las colas comunicadas por Windows. Seleccionar las impresoras físicas deseadas y activar **Modo DEMO**. Elegir QR del establecimiento, página de prueba o PDF ficticio autorizado y pulsar **Imprimir prueba en…**. Esa pulsación autoriza una sola copia. No se utiliza `window.print` ni un diálogo de impresión. Las colas virtuales no constituyen una prueba física y están bloqueadas como destino.

El agente se instala por usuario, en `%LOCALAPPDATA%\GOImprimir\Agent`, con acceso desde Inicio y arranque al iniciar sesión. La credencial permanente se genera en Windows y se cifra con DPAPI para ese usuario; no se incluye una contraseña estática. La descarga incorpora un permiso de vinculación de un solo uso, caducado a los 15 minutos. Reinstalar conserva el equipo y sus selecciones, rotando la credencial. Desvincular en GO revoca el acceso. El agente solo inicia conexiones salientes; no abre un puerto de administración.

Los tres contenidos DEMO se generan desde plantillas cerradas. El PDF ficticio y su imagen de impresión proceden exactamente de la misma trama. No se analiza un PDF subido por el usuario ni se habilita un conversor general de documentos. QR conserva el enlace público del establecimiento configurado por el servidor. El diario previo al envío impide repetir un trabajo tras doble pulsación, caída o reinicio del proceso.

**Enviado a cola** acredita recepción por Windows. **Finalizado según Windows** exige evidencia explícita de la cola y no sustituye comprobar la hoja. Si el trabajo desaparece sin evidencia, GO muestra resultado sin confirmar y exige revisar la impresora antes de crear otra prueba. No se reimprime automáticamente.

## Comprobaciones realizadas

- Compilación C# del instalador y host; Node portable firmado por su fabricante incluido en un EXE de unos 35 MB.
- Descarga autenticada real HTTP 200 y validación nativa del EXE descargado, sin instalarlo.
- Detección real de las colas Windows, contrato de capacidades y DPAPI entre procesos nuevos.
- Renderizado nativo XPS de las tres plantillas sin llamar a una impresora.
- API/PostgreSQL temporal: permisos, separación entre negocios, selección y versiones, consentimiento, caducidad, revocación, reinstalación y protección contra duplicados.
- Agente compilado conectado a API/PostgreSQL temporal: vinculación real, inventario real y reconexión con la misma identidad tras reiniciar su proceso; ninguna orden de impresión creada.
- Regresiones web/API/PostgreSQL, TypeScript y compilaciones. Resultados concretos en la entrega de esta ejecución.
- Conservación verificada mediante huellas: 18 pedidos, 25 documentos registrados, tarifas, productos, configuración y cinco objetos de la demo sin cambios.

## Incidencias que impiden la aceptación completa

1. Este Windows solo comunica PDF, XPS, fax, OneNote y AnyDesk: no hay impresora física instalada. Falta conectar una impresora con su controlador, autorizar una prueba y comprobar que sale la hoja correcta.
2. Falta la instalación interactiva por doble clic y el reinicio completo de Windows supervisados. Se ha comprobado la persistencia criptográfica y del servidor, y el reinicio del proceso, no un reinicio del ordenador.
3. Falta un segundo Windows limpio y una dirección HTTPS autorizada de GO accesible desde él. Este artefacto está vinculado al servidor local `127.0.0.1:5190`; la demo privada Tailscale HTTP no habilita por sí sola una instalación remota. La versión para otra dirección debe compilarse con ese origen HTTPS aprobado y el backend debe configurarse con el mismo origen y su instalador. No se ha publicado ningún servicio ni cambiado firewall/Tailscale.
4. El instalador GO no tiene aún firma de editor Authenticode. No se han desactivado ni saltado protecciones de Windows. La firma comercial de distribución queda pendiente; el runtime Node sí conserva una firma OpenJS válida.

Migración local versionada: `20261019124157_go_print_desktop_demo.sql`; tablas privadas `agent_enrollments`, `desktop_agent_settings`, `demo_print_jobs` y marca `local_agents.demo_only`. Aplicada únicamente a bases temporales y a la base local verificada de esta demo. La credencial DEMO no puede utilizar los endpoints que entregan documentos de clientes. Se mantienen cuarentena, tarifas, identidad, permisos y agente anterior.
