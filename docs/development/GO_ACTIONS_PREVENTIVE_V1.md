# GO Acciones — prevención contextual (DEV)

## Alcance implementado

La primera regla operativa compara las actividades futuras ya visibles en Agenda GO de la cuenta y el contexto activos. Solo señala un solapamiento si ambas actividades tienen inicio y fin o duración explícitos guardados. La detección es determinista; no usa una duración visual predeterminada, no estima desplazamientos y no modifica la agenda.

La propuesta muestra el motivo, la consecuencia, la fuente interna y su vigencia. **Revisar cambio** abre el selector existente; el usuario debe confirmar allí. **No sugerir** guarda una decisión acotada en el documento local de seguimiento existente, aislada por usuario y contexto, con caducidad de 30 días y máximo de 200 registros. Una modificación del horario produce una identidad de propuesta nueva.

La consulta opcional a GO IA solo prellena el asistente central mediante una solicitud local de un solo uso, limitada a cinco minutos y vinculada a la cuenta. No se envía hasta que la persona lo haga explícitamente y pasan los controles de consentimiento y presupuesto existentes. No se incluye contacto, teléfono, dirección ni una autorización de acción.

## Fuentes y disponibilidad

| Fuente | Hallazgo de esta revisión | Uso en esta entrega |
|---|---|---|
| Agenda GO | Horarios existentes autorizados para la cuenta/contexto. | Conectada para la regla de solapamiento; ningún servicio externo. |
| DGT NAP, incidencias DATEX2 | Publica el conjunto oficial y describe acceso HTTPS pull, pero la ficha consultada no facilita una URL de descarga que permita integrar/verificar el feed desde este entorno. | No conectado; no se presenta tráfico externo como comprobado. [Ficha oficial](https://nap.dgt.es/es/dataset/incidencias-dgt-datex2-v3-7) |
| AEMET OpenData | Acceso gratuito sujeto a una clave personal. No hay una clave configurada/autorizada disponible para esta tarjeta. | No conectado. [Información oficial](https://opendata.aemet.es/centrodedescargas/info) |
| Open-Meteo gratuito | Sus condiciones limitan el plan gratuito a usos no comerciales. | No reutilizado para una función comercial de GO. [Condiciones](https://open-meteo.com/en/terms) · [Planes](https://open-meteo.com/en/pricing) |

No se han consultado APIs externas, contratado proveedores ni generado gastos. Clima, tráfico, transporte, horarios, distancias y márgenes de viaje quedan fuera de las alertas hasta contar con una fuente autorizada, accesible y con condiciones compatibles.

## Persistencia y dependencias

No cambia Supabase, Railway ni el esquema de base de datos. El rechazo opcional se añade al documento de seguimiento que ya guarda AsyncStorage bajo clave de cuenta/contexto; se valida, acota, vence y se depura al abrir el centro de acciones. Las propuestas se recalculan a partir del calendario existente y no constituyen una agenda paralela.

## Verificación

Las pruebas dirigidas cubren solapamiento, horarios adyacentes, ausencia de duración sin estimación, aislamiento de cuenta/contexto, cancelación/eliminación, identidad al cambiar el horario, caducidad del aviso, persistencia del rechazo y borrador IA de un solo uso. La comprobación TypeScript y el control general de ventanas se registran por separado en la entrega; no equivalen a validación física en iPhone.
