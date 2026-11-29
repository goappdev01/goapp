# Evidencia técnica · F02 misión 01 · 29-11-2026

Resultado técnico modular: 480 casos cubiertos, 477 pasados y 3 omitidos por ExecutionPolicy. La última corrección dirigida pasó sus 3 casos en 166,622 s. No equivale a validación productiva.

Entorno: PC2 Windows, Python 3.12.14 existente, Node existente. Fixtures temporales, Git bare desechable y transportes falsos para Trello/Codex/GitHub. No hay cuentas, tarjetas o publicaciones reales en las pruebas. Las siguientes cifras son cobertura por módulos y repeticiones dirigidas, no una única pasada global ni validación productiva.

| Módulo | Casos | Resultado final |
|---|---:|---|
| `test_acceptance` | 4 | Pasa |
| `test_bridge` | 35 | Pasa |
| `test_chatgpt_entry` | 40 | Pasa |
| `test_continuous_queue` | 8 | Pasa |
| `test_executor` | 15 | Pasa |
| `test_expo_device_access` | 3 | Pasa |
| `test_expo_links` | 16 | Pasa |
| `test_factory` | 24 | Pasa |
| `test_factory_bridge_guards` | 12 | Pasa |
| `test_factory_f02_tools` | 6 | Pasa |
| `test_factory_launcher` | 4 | 1 pasa; 3 omitidas por ExecutionPolicy/PSSecurityException |
| `test_factory_mission_cycle` | 5 | Pasa |
| `test_factory_missions` | 12 | Pasa |
| `test_factory_process` | 3 | Pasa |
| `test_factory_remote` | 31 | Pasa |
| `test_factory_reservation` | 6 | Pasa |
| `test_factory_reservation_runtime` | 7 | Pasa |
| `test_factory_schedule` | 10 | Pasa |
| `test_factory_v2` | 102 | Pasa |
| `test_http_safety` | 1 | Pasa |
| `test_orbit_v2` | 7 | Pasa |
| `test_receiver` | 38 | Pasa |
| `test_safety` | 30 | Pasa |
| `test_wheel` | 58 | 55 intactas pasan; 3 casos corregidos/nuevo pasan en ejecución dirigida |
| `test_wheel_http` | 3 | Pasa |

## Alcance y correcciones de fixtures

- Protocolo común: 12 pruebas y ciclo: 5; carrera real de dos hilos F01/F02 sobre un SQLite temporal, exclusión por tarjeta/versión, independencia de misiones, locks de recursos, fencing, heartbeat, pausa, reinicio, recuperación, identidad/cuota, límites y no repetición de efectos ambiguos. Reserva antigua + runtime: 13 pruebas adicionales. La comprobación conjunta dirigida de estos cuatro módulos pasó 30 casos.
- El lote combinado de nuevos controles, utilidades, Job Objects y seguridad pasó 55 casos antes de añadir la prueba de exclusión entre protocolos. Es cobertura solapada; no se suma otra vez al total.
- Los 102 casos V2 pasaron en 407,177 s. La pasada original de Wheel detectó dos expectativas incompatibles con las protecciones vigentes. Se conservan las 55 pruebas intactas y se verifican separadamente los dos ciclos afectados y un nuevo caso de reinicio.
- Fixtures antiguos corregidos: mock de `read_card` admite `archive`; respuestas HTTP incluyen `orbit-v2.html`; orden explícito por `pos`; etiquetas PARADO; instrucciones sintéticas V1 completas. No se afloja la prohibición real de ejecutar V2 desde una cola V1.
- El fixture de ciclos simula la expiración del backoff solo en su base temporal; mantiene la conciliación de la respuesta perdida y las aserciones de una sola publicación/comentario. La prueba nueva llama `pause_on_startup`, igual que el servidor real, y exige conservar el efecto incierto sin reactivar.
- Dos mocks de entorno del ejecutor usan una copia de `os.environ`, sin restaurar el entorno nativo de Windows: la restauración anterior eliminaba valores vacíos de la configuración Git heredada. No se modifica la configuración Git, credenciales ni protecciones reales.
- La primera ejecución conjunta agotó 600 s; dos pasadas modulares iniciales agotaron 240 s. No se declaran superadas. Se completaron módulos por separado y únicamente se repitieron los casos corregidos. Un diagnóstico limitado a 35 s también expiró durante comandos Git de un fixture; no acredita un fallo de producción ni una prueba superada.

## Pruebas adicionales

- Node: 14 pruebas de las cuatro suites `tests/*.test.mjs` pasadas.
- Sintaxis de `orbit-v2.js` y `remote.js`, `compileall` Python y `git diff --check`: pasados.
- Job Objects: tres pruebas con procesos Python reales e inocuos en Windows; finalización normal, descendiente tras salida del padre y parada del árbol propio. No se toca ningún servicio del propietario.
- Tres pruebas del lanzador PowerShell están omitidas porque el equipo devuelve `PSSecurityException`. No se usa Bypass ni se altera ExecutionPolicy. La sintaxis del lanzador sí pasa.
- No hay modificaciones TypeScript, móviles o backend: no procede repetir compilación móvil, migraciones ni despliegues para estos archivos de fábrica.

## Límites de esta evidencia

No se ha ejecutado F02-SMOKE-001 real, no se han validado credenciales Trello ni el emparejamiento/coordinador originales. La consulta oficial de cuenta/cuota no equivale a ejecutar una misión. Los adaptadores productivos del nuevo ciclo requieren provisionamiento confiable en el coordinador recuperado. No hay prueba física, conexión real F01/F02 ni aceptación productiva. Producción permanece pausada, sin inferencias de pago ni gasto de API.
