# GO IA: preparación de búsqueda comercial

Rama desde desarrollo, base 29eaf7f878bb47193eadd16c86dbd7cd8e2a039f. Sin SQL, migraciones, cambios de servicios o consultas de pago. PC1; 8089 conserva el consolidado previo hasta incorporación autorizada.

## Conexión preparada

POST /central-assistant/commerce/search bajo el router ADMIN existente, con JWT y membresía vigentes. El cliente autenticado común admite esta ruta. respondCentralCommerce en centralAiResponse.ts utiliza el transporte Responses y medición central existentes. No se crea otro chat, motor de compras o reservas.

Entrada: query pública de 2–120 caracteres; allowExternal explícito; requestId UUID obligatorio para consulta externa. La autorización se refiere a ese texto exacto, no a la conversación. Reintentar el mismo ID pasa por la deduplicación del ledger existente. No hay reintentos automáticos. Tiempo máximo de servidor 30 segundos.

Primero se leen los catálogos internos mediante conectores del mismo ámbito/autorización. La implementación actual GO Empresa utiliza exclusivamente los endpoints publicados existentes de empresas y servicios/productos activos: hasta seis empresas y diez coincidencias por empresa. No representa una búsqueda exhaustiva. La respuesta identifica el catálogo parcial y no interpreta falta de coincidencia como inexistencia. No se leen configuraciones privadas ni se cambia de identidad.

No se encontró un endpoint servidor de búsqueda comercial global de Marketplace. Su conector queda explícitamente pendiente, nunca se sustituye por datos ficticios. El contrato permite conectarlo sin cambiar el flujo. Los tests inyectan dos catálogos sintéticos para comprobar el orden, sin presentarlos como conexiones reales.

Para búsqueda externa se exigen simultáneamente GO_RUNTIME_ENV=development, configuración central habilitada, GO_CENTRAL_COMMERCE_PREVIEW_ENABLED=true en el endpoint, GO_CENTRAL_COMMERCE_WEB_ENABLED=true y GO_CENTRAL_COMMERCE_PAID_AUTHORIZED=true, más el consentimiento del request. Ninguna variable ha sido activada. La configuración de ejemplo mantiene false. El entorno de producción no habilita esta preparación.

La petición externa aislada contiene únicamente la query pública, store:false, una herramienta web_search, max_tool_calls:1 y hasta 1.200 tokens de salida. No contiene historial, ofertas internas, personas, ubicación precisa, adjuntos, tableros o incidencias. Se rechazan direcciones de correo, teléfonos largos, enlaces y consultas multilínea; ese filtro no certifica anonimización: la futura UI debe mostrar el texto público exacto antes de autorizar.

Las fuentes citadas se validan como HTTPS sin credenciales e incluyen checkedAt y etiqueta sin confirmar. Se exige respuesta y búsqueda completadas, uso válido y al menos una cita válida. La respuesta visible incorpora fecha y fuentes; las afirmaciones externas siguen siendo observaciones sin confirmación del vendedor. Un resultado sin evidencia no recibe éxito ni devolución automática de la reserva máxima.

## Presupuesto y compatibilidad

Modelo existente gpt-5.4-mini, compatible con Responses/web_search según su ficha oficial. No se cambia el modelo. Precio consultado el 06/12/2026: 0,75 USD/M tokens de entrada, 4,50 USD/M de salida; web_search 10 USD/1.000 llamadas más tokens de contenido. centralAiBudget.ts calcula tokens y 10.000 microUSD por búsqueda. Se conserva la reserva durable existente de 200.000 microUSD (0,20 USD); no se amplía saldo ni se cambia el esquema.

Se limita a una llamada de búsqueda y una de modelo, entrada facturada máxima de 128.000 tokens y salida máxima 1.200. El coste real se liquida con settleCentralTurn; fallos inciertos mantienen la reserva máxima. La respuesta incluye llamadas, búsquedas, tokens, coste y saldo confirmado del ledger. El desglose durable específico por tipo de herramienta en el registro transversal aiUsage no se añade: requiere revisar su contrato existente, sin migración en esta tarjeta.

Ejemplo orientativo: una búsqueda + 2.000 tokens de entrada totales + 400 de salida = 0,0133 USD. No es un precio garantizado por consulta. Antes de activar, contrastar uso real/facturación y límites con una consulta expresamente autorizada; no se hizo aquí.

## Reutilización y pendientes

Las ofertas internas conservan precio desconocido como null y existencias sin confirmar. Las observaciones web se devuelven con citas, sin convertir una respuesta generada en un catálogo de ofertas verificadas ni inventar filas de comparación. Las comparativas estructuradas internas/externas se conectarán al motor GO Compras cuando exista el adaptador de producto/variante/cantidad/procedencia; no se crea un segundo comparador ni se comparan unidades incompatibles.

Los futuros conectores comerciales y scrapers deberán ser de solo lectura, con fuentes autorizadas, términos/robots/permisos revisados, límites, aislamiento y procedencia. No se habilita un fetch de URLs arbitrarias. No se contratan proveedores. Ética podrá intervenir como política transversal opcional; no se introduce dependencia obligatoria ni se simula una aprobación ética.

Compras, reservas y contrataciones continúan en sus motores y confirmaciones existentes. Esta búsqueda no dispone de herramientas de escritura, checkout, envío o reserva. No se ha añadido todavía un control visual de búsqueda dentro del chat: queda pendiente conectar el resultado a la UI común y a las comparativas sin anunciar una función activa ni activar consultas de pago. No requiere reconstrucciones o acceso a producción.

## Evidencia

Pruebas simuladas de orden interno/externo, flags, consentimiento, privacidad, cuota, fallos de evidencia y coste, junto con regresión de GO IA. TypeScript bibliotecas/API/móvil y salvaguardas. La validación no certifica ofertas reales ni facturación en vivo. Pendientes: endpoint Marketplace, adaptadores de comparación, UI de fuentes/consentimiento, autorización de activación y comprobación física.

Fuentes oficiales:
- https://developers.openai.com/api/docs/guides/tools-web-search
- https://developers.openai.com/api/docs/models/gpt-5.4-mini
- https://developers.openai.com/api/docs/pricing
