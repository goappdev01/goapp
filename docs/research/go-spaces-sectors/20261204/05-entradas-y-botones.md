# 05 · Entradas y botones: 81 fichas sectoriales

**G — propuesta funcional para validación; sin programación, permisos concedidos, contratación ni cobros activados.** Cada ficha contiene ocho campos. «Acciones» describe intenciones: ejecutarlas exige la autoridad del [anexo 06](06-arquitectura-permisos.md); «Motor» señala reutilización o ampliación futura, con el estado real del [anexo 04](04-motores-y-dependencias.md). La prioridad y puerta de validación son las del [documento maestro](README.md).

## Entrada común propuesta

Reutilizar la presentación y adaptación de **Busca Empresa**: cuadrícula inicial **3×3**, información arriba y **buscador debajo**, con nueve entradas:

| | | |
| --- | --- | --- |
| Promotoras | Constructoras | Inmobiliarias |
| Aseguradoras | Hoteles y alojamientos | Comunidades de propietarios |
| Empresas | Particulares | Otros sectores |

**G — identidad propuesta de las entradas:** reutilizar iconografía y tokens de la biblioteca GO; no crear nueve logotipos. El color diferencia áreas, no estados de incidencia. Contraste, tamaño táctil y legibilidad deberán probarse antes de aprobar la UI.

| Sector | Icono semántico propuesto | Familia de color propuesta |
|---|---|---|
| Promotoras | Conjunto de edificios | Dorado |
| Constructoras | Casco/obra | Naranja |
| Inmobiliarias | Casa con llave | Turquesa |
| Aseguradoras | Escudo con inmueble | Azul |
| Hoteles y alojamientos | Cama/establecimiento | Violeta |
| Comunidades de propietarios | Edificio y personas | Verde |
| Empresas | Centro de trabajo | Índigo |
| Particulares | Hogar | Coral |
| Otros sectores | Cuadrícula de actividades | Gris pizarra |

Separar **Crear/configurar**, **Abrir empresa/espacio existente** y **Ver demo**. La empresa con selección válida abre directamente su contexto autorizado; con varias, se elige entre las visibles. No exigir selector sectorial al entrar cada día. En Particulares se abre el espacio personal autorizado, sin crear una empresa ficticia. La demo queda aislada y rotulada, sin operaciones externas reales.

El buscador combina sectores, subsectores y empresas visibles, sin revelar entidades privadas. La selección sectorial propone configuración; no concede acceso. Denominaciones completas, iconos semánticos, filas adaptadas al texto y controles cercanos al pulgar. Mantener lateralidad, posición de flotantes, circularidad y tipografía GO. Listados cortos crecen desde abajo sobre sus controles, sin invertir datos; desplazamiento si no caben.

**G — nombres.** «Comunidades de propietarios» incluye su administración; «Reservas comerciales» distingue retener una unidad de concertar una visita; «Entregas y recepción» separa recepción constructor–promotor de entrega física/documental; «Otros sectores» permite subsectores. Son elecciones de producto, no nombres impuestos legalmente. Los IDs permanecen aunque ADMIN publique una etiqueta nueva.

## Lectura de motores y controles comunes

- **ESP:** espacios/plantillas existentes bajo sus permisos actuales; la colaboración se propone ampliar.
- **GO / AGENDA:** composición, seguimiento, calendario y avisos comunes; no prueba de ejecución, envío o recepción externa.
- **CAT / COMPRAS:** catálogo y listas canónicas; no acreditan stock, pedido, factura o pago.
- **SERV:** reservas legítimas de servicios, con límites auditados; adaptar retención inmobiliaria requiere autoridad nueva.
- **DOC / ACC / DEC:** reutilizar archivos, identidad y patrones existentes; expediente versionado, accesos contextuales y decisiones multiempresa son ampliaciones propuestas C/D.
- **VISUAL:** dependencia PR74 no integrada; **IA:** asistente central, solo propuestas con fuentes y revisión; no ejecutor general.

Todas las fichas heredan acceso privado por defecto, compartición deliberada sin ampliar facultades ni recompartir por defecto, vigencia y revocación según 06. No se puede recuperar una copia descargada. Cada decisión referencia objeto y revisión; contactos y nombres no acreditan contratos o competencias.

**Incidencias:** alta roja; amarillo solo con actuación concreta confirmada; verde por confirmación expresa del actor autorizado. Una asignación, consulta, resultado declarado, rechazo o pago no sustituyen esa comprobación. Los otros estados pertenecen a sus objetos propios. Avisos requieren fuente de fecha, preferencias y evidencia disponible; no son notificación fehaciente ni garantía de emergencias.

Al autorizarse controles móviles, adaptar con GoPressable, promesa de onPress o busy propio: respuesta visual inmediata, bloqueo de duplicados, error contextual y reintento seguro, conservando geometría. No declarar éxito antes del recibo correspondiente.

## Catálogo propuesto

### P · Promotoras

**P1 · Promociones**

- **Información:** Bloques, unidades, anexos y responsables por fase.
- **Acciones:** Crear estructura; abrir avance; preparar entrega.
- **Usuarios/compartición:** Promotora y técnicos; agencias solo ficha autorizada.
- **Documentación:** Proyecto, licencia y memoria versionados.
- **Registros/relaciones:** Promoción ↔ empresa GO; viviendas ↔ anexos.
- **Motor transversal:** ESP; GO; DOC; ACC.
- **Estados/fechas/avisos:** Borrador/activa/retirada; hitos pactados; aviso responsable.
- **Oportunidad comercial:** Expediente continuo desde promoción hasta posventa.

**P2 · Obra y avance**

- **Información:** Frentes, hitos y evidencias de ejecución.
- **Acciones:** Comparar previsto/observado; solicitar revisión del avance.
- **Usuarios/compartición:** Promotora, constructora y DF por cometido.
- **Documentación:** Planificación, fotos fechadas e informes técnicos.
- **Registros/relaciones:** Hito ↔ zona ↔ actuación ↔ evidencia.
- **Motor transversal:** ESP; GO; AGENDA; DEC.
- **Estados/fechas/avisos:** Previsto/declarado/comprobado; fecha real; alertas de desviación.
- **Oportunidad comercial:** Visibilidad del avance entre empresas participantes.

**P3 · Contratos y empresas**

- **Información:** Partes, alcance, vigencia y facultades acreditadas.
- **Acciones:** Relacionar empresa; proponer encargo; solicitar aprobación.
- **Usuarios/compartición:** Dirección y administración; contraparte ve su contrato.
- **Documentación:** Contrato, anexos y delegaciones con revisión.
- **Registros/relaciones:** Parte GO ↔ participación ↔ contrato ↔ promoción.
- **Motor transversal:** ACC; DOC; DEC; GO.
- **Estados/fechas/avisos:** Borrador/revisado/acreditado; vigencia; aviso de revisión.
- **Oportunidad comercial:** Coordinación interempresarial con alcance contractual visible.

**P4 · Comercialización**

- **Información:** Oferta autorizada, unidades y canales participantes.
- **Acciones:** Preparar ficha; publicar revisión; solicitar retención.
- **Usuarios/compartición:** Promotora y agencias; interesados separados por canal.
- **Documentación:** Memoria comercial, condiciones y oferta vigente.
- **Registros/relaciones:** Unidad única ↔ oferta ↔ canal ↔ interesado.
- **Motor transversal:** CAT; SERV; DOC; DEC.
- **Estados/fechas/avisos:** No publicable/disponible/retenida; vencimiento expreso; aviso comercial.
- **Oportunidad comercial:** Distribución autorizada sin duplicar inventario comercial.

**P5 · Personalizaciones**

- **Información:** Opciones incluidas, extras y cortes por avance.
- **Acciones:** Explorar acabado; comprobar viabilidad; presentar presupuesto.
- **Usuarios/compartición:** Comprador propio, técnico y comercial; proveedor solo especificación.
- **Documentación:** Selección VISUAL, oferta y anexo aprobado.
- **Registros/relaciones:** Elemento ↔ selección/revisión ↔ presupuesto ↔ actuación.
- **Motor transversal:** VISUAL; CAT; COMPRAS; DEC.
- **Estados/fechas/avisos:** Propuesta/viable/contratada/instalada/comprobada; corte documentado; aviso comprador.
- **Oportunidad comercial:** Opciones complementarias vinculadas a ejecución comprobable.

**P6 · Compradores**

- **Información:** Relación acreditada, unidad y gestiones pendientes.
- **Acciones:** Preparar invitación; pedir documentación; consultar pendientes.
- **Usuarios/compartición:** Comprador y gestor asignado; cartera privada.
- **Documentación:** Documentos comerciales autorizados y comunicaciones pertinentes.
- **Registros/relaciones:** Parte GO ↔ relación temporal ↔ unidad.
- **Motor transversal:** ACC; DOC; GO; AGENDA.
- **Estados/fechas/avisos:** Invitación/relación vigente/revocada; citas; avisos autorizados.
- **Oportunidad comercial:** Atención del comprador durante su recorrido.

**P7 · Inspecciones**

- **Información:** Checklist, elemento revisado y observaciones verificables.
- **Acciones:** Inspeccionar; registrar defecto; solicitar actuación y comprobación.
- **Usuarios/compartición:** Técnicos designados; comprador solo inspección propia autorizada.
- **Documentación:** Plantilla/revisión, fotos y resultado técnico.
- **Registros/relaciones:** Inspección ↔ zona ↔ incidencia ↔ actuación.
- **Motor transversal:** ESP; GO; DOC; DEC.
- **Estados/fechas/avisos:** Iniciada/presentada/revisada; fecha visita; aviso de pendientes.
- **Oportunidad comercial:** Servicio de inspección y coordinación de repasos.

**P8 · Entregas**

- **Información:** Cita, inventario, llaves y paquete documental.
- **Acciones:** Revisar paquete; realizar entrega; registrar observaciones.
- **Usuarios/compartición:** Promotora y receptor; documentos seleccionados para cada parte.
- **Documentación:** Acta, inventario y manifiesto de versiones.
- **Registros/relaciones:** Entrega ↔ unidad ↔ receptor ↔ documentos.
- **Motor transversal:** DOC; ACC; SERV; DEC.
- **Estados/fechas/avisos:** Preparada/citada/realizada; documentación pendiente/completa; recordatorios.
- **Oportunidad comercial:** Entrega organizada y continuidad hacia el propietario.

**P9 · Posventa**

- **Información:** Defecto comunicado, antecedentes y garantía referenciada.
- **Acciones:** Comunicar; proponer reparación; comprobar; discrepar o reabrir.
- **Usuarios/compartición:** Propietario, posventa y ejecutor limitado al encargo.
- **Documentación:** Aviso, dictamen, garantía y evidencias de reparación.
- **Registros/relaciones:** Incidencia ↔ entrega ↔ actuación ↔ comprobación.
- **Motor transversal:** ESP; GO; AGENDA; DEC.
- **Estados/fechas/avisos:** Roja/amarilla/verde según regla común; plazos con fuente.
- **Oportunidad comercial:** Atención continuada y servicios posteriores autorizados.

### C · Constructoras

**C1 · Obras**

- **Información:** Emplazamiento, alcance, promotor y responsables acreditados.
- **Acciones:** Abrir obra; configurar zonas; consultar encargos.
- **Usuarios/compartición:** Constructora y participantes autorizados por obra.
- **Documentación:** Proyecto, contrato y autorizaciones pertinentes.
- **Registros/relaciones:** Obra ↔ espacio ↔ contrato ↔ participaciones.
- **Motor transversal:** ESP; ACC; DOC; GO.
- **Estados/fechas/avisos:** Preparación/activa/retirada; inicio previsto/real; aviso responsable.
- **Oportunidad comercial:** Gestión conjunta de varias obras delimitadas.

**C2 · Planos y revisiones**

- **Información:** Documento, revisión, página y finalidad autorizada.
- **Acciones:** Incorporar original; comparar revisiones; solicitar validación.
- **Usuarios/compartición:** Autores y DF revisan; oficios reciben versión autorizada.
- **Documentación:** Original CAD/IFC; derivado PDF/imagen identificado.
- **Registros/relaciones:** Plano/revisión ↔ zona ↔ incidencias ancladas.
- **Motor transversal:** DOC; ESP; DEC.
- **Estados/fechas/avisos:** Borrador/autorizado/sustituido; fecha publicación; aviso de cambio.
- **Oportunidad comercial:** Distribución controlada y reducción de consultas ambiguas.

**C3 · Planificación y avance**

- **Información:** Tareas, dependencias declaradas e hitos de obra.
- **Acciones:** Proponer secuencia; programar; documentar avance comprobado.
- **Usuarios/compartición:** Jefatura y equipos; cada subcontrata ve su alcance.
- **Documentación:** Plan de trabajo e informes de avance.
- **Registros/relaciones:** Hito ↔ actuación ↔ equipo ↔ zona.
- **Motor transversal:** GO; AGENDA; DEC.
- **Estados/fechas/avisos:** Previsto/programado/ejecutado declarado/revisado; fechas; aviso de bloqueo.
- **Oportunidad comercial:** Coordinación de frentes y compromisos verificables.

**C4 · Equipos y subcontratas**

- **Información:** Empresas canónicas, encargos y responsables temporales.
- **Acciones:** Relacionar participación; solicitar aceptación; coordinar acceso.
- **Usuarios/compartición:** Jefatura, subcontrata y técnicos; acceso por encargo.
- **Documentación:** Contrato, designación y documentación necesaria del trabajo.
- **Registros/relaciones:** Parte GO ↔ participación ↔ obra ↔ actuación.
- **Motor transversal:** ACC; GO; DOC; AGENDA.
- **Estados/fechas/avisos:** Propuesta/aceptada/vigente/revocada; duración; aviso de acceso.
- **Oportunidad comercial:** Coordinación de una cadena de ejecución.

**C5 · Materiales y suministros**

- **Información:** Especificación, cantidades verificadas y destino previsto.
- **Acciones:** Preparar lista; pedir oferta; registrar entrega observada.
- **Usuarios/compartición:** Compras, almacén y oficio; proveedor solo solicitud propia.
- **Documentación:** Ficha, oferta, albarán y prueba de recepción.
- **Registros/relaciones:** Elemento ↔ material ↔ lista ↔ suministro.
- **Motor transversal:** COMPRAS; CAT; GO; DOC.
- **Estados/fechas/avisos:** Necesario/solicitado/recibido/verificado; fecha requerida; alerta de falta.
- **Oportunidad comercial:** Suministros contextualizados sin inventar stock o pedido.

**C6 · Proveedores**

- **Información:** Especialidad, cobertura declarada y antecedentes del encargo.
- **Acciones:** Buscar autorizado; comparar alcance; preparar solicitud.
- **Usuarios/compartición:** Compras y jefatura; cada proveedor ve su oferta.
- **Documentación:** Oferta, ficha y condiciones con fecha.
- **Registros/relaciones:** Parte GO ↔ oferta ↔ obra ↔ encargo.
- **Motor transversal:** CAT; ACC; GO; DEC.
- **Estados/fechas/avisos:** Candidato/revisado/seleccionado; vigencia oferta; aviso comprador.
- **Oportunidad comercial:** Captación de servicios con selección humana.

**C7 · Incidencias y repasos**

- **Información:** Defecto localizado, impacto y evidencia original.
- **Acciones:** Registrar; encargar repaso; presentar resultado; solicitar revisión.
- **Usuarios/compartición:** Oficio asignado y revisor; promotor según alcance.
- **Documentación:** Fotos, petición, resultado y disconformidad.
- **Registros/relaciones:** Incidencia ↔ versión ↔ actuación ↔ revisión.
- **Motor transversal:** ESP; GO; AGENDA; DEC.
- **Estados/fechas/avisos:** Roja/amarilla/verde según regla común; visita y vencimiento.
- **Oportunidad comercial:** Repasos trazables entre contratista y receptor.

**C8 · Mediciones y certificaciones**

- **Información:** Partidas, unidades, periodo y cantidades contrastadas.
- **Acciones:** Preparar medición; presentar certificación; solicitar revisión.
- **Usuarios/compartición:** Contratista, DF y aprobador económico por facultad.
- **Documentación:** Medición, precios contratados y certificación versionada.
- **Registros/relaciones:** Partida ↔ zona ↔ contrato ↔ certificación.
- **Motor transversal:** DOC; DEC; GO; CAT.
- **Estados/fechas/avisos:** Borrador/presentada/aprobada; facturada/pago acreditado separados; avisos.
- **Oportunidad comercial:** Preparación documental de certificación con revisión competente.

**C9 · Entregas y recepción**

- **Información:** Ámbito terminado, reservas y documentos de cierre.
- **Acciones:** Preparar recepción; registrar reservas; acreditar subsanación.
- **Usuarios/compartición:** Constructor y promotor; DF aporta documentación técnica.
- **Documentación:** Acta, certificado final y documentación ejecutada.
- **Registros/relaciones:** Recepción ↔ contrato ↔ reservas ↔ subsanaciones.
- **Motor transversal:** DOC; DEC; ACC; GO.
- **Estados/fechas/avisos:** Propuesta/recibida con-sin reservas; fechas acreditadas; seguimiento.
- **Oportunidad comercial:** Cierre contractual diferenciado de llaves y tareas.

### I · Inmobiliarias

**I1 · Inmuebles**

- **Información:** Unidad física, características comprobadas y disponibilidad autorizada.
- **Acciones:** Abrir ficha; completar pendientes; preparar publicación.
- **Usuarios/compartición:** Propietario y agencia; público solo versión aprobada.
- **Documentación:** Plano, fotografías y documentación identificativa pertinente.
- **Registros/relaciones:** Inmueble ↔ propietario ↔ encargo ↔ oferta.
- **Motor transversal:** ESP; DOC; ACC; CAT.
- **Estados/fechas/avisos:** Borrador/revisado/publicable; actualización; aviso de dato pendiente.
- **Oportunidad comercial:** Ficha compartible y mantenimiento del inventario autorizado.

**I2 · Propietarios y encargos**

- **Información:** Titular declarado, mandato y facultades de agencia.
- **Acciones:** Relacionar propietario; revisar encargo; renovar autorización.
- **Usuarios/compartición:** Agencia y propietario; sin revelar otros mandatos.
- **Documentación:** Encargo, acreditación y condiciones revisadas.
- **Registros/relaciones:** Parte GO ↔ inmueble ↔ encargo/vigencia.
- **Motor transversal:** ACC; DOC; DEC; GO.
- **Estados/fechas/avisos:** Pendiente/revisado/vigente/caducado; fechas; aviso de renovación.
- **Oportunidad comercial:** Gestión del mandato y atención al propietario.

**I3 · Interesados y compradores**

- **Información:** Necesidad declarada, canal y unidades autorizadas.
- **Acciones:** Registrar interés; proponer visita; preparar seguimiento.
- **Usuarios/compartición:** Agente asignado; interesado propio; privacidad entre agencias.
- **Documentación:** Consentimientos aplicables, solicitudes y oferta presentada.
- **Registros/relaciones:** Interesado ↔ canal ↔ inmueble ↔ propuesta.
- **Motor transversal:** ACC; GO; SERV; DOC.
- **Estados/fechas/avisos:** Interés/seguimiento/desistimiento; próxima acción; aviso al agente.
- **Oportunidad comercial:** Seguimiento comercial con información pertinente por canal.

**I4 · Visitas**

- **Información:** Asistentes autorizados, inmueble y acceso necesario.
- **Acciones:** Proponer horario; confirmar cita; registrar resultado.
- **Usuarios/compartición:** Agente, anfitrión e interesado; contacto mínimo necesario.
- **Documentación:** Instrucciones de acceso y ficha de visita.
- **Registros/relaciones:** Visita ↔ servicio/cita ↔ inmueble ↔ participantes.
- **Motor transversal:** SERV; AGENDA; GO; ACC.
- **Estados/fechas/avisos:** Propuesta/confirmada/realizada/no realizada; horario; recordatorio.
- **Oportunidad comercial:** Coordinación de visitas presenciales o acompañadas.

**I5 · Recorridos y planos**

- **Información:** Representaciones, versión y zonas documentadas.
- **Acciones:** Abrir recorrido; anotar duda; solicitar comprobación.
- **Usuarios/compartición:** Agencia y destinatario autorizado; original técnico restringido.
- **Documentación:** Plano, fotos, panorama y aviso de estimación.
- **Registros/relaciones:** Representación/revisión ↔ inmueble ↔ consulta localizada.
- **Motor transversal:** ESP; DOC; GO.
- **Estados/fechas/avisos:** Borrador/publicable/sustituido; fecha captura; aviso de actualización.
- **Oportunidad comercial:** Presentación contextual y consultas previas a visita.

**I6 · Reservas comerciales**

- **Información:** Unidad única, condiciones y solicitante autorizado.
- **Acciones:** Preparar solicitud; pedir retención; confirmar/liberar con autoridad.
- **Usuarios/compartición:** Propietario/promotora decide; agencia solicita; interesado propio.
- **Documentación:** Oferta/revisión, condiciones y decisión acreditada.
- **Registros/relaciones:** Unidad ↔ retención ↔ canal ↔ interesado.
- **Motor transversal:** DEC; ACC; DOC; SERV.
- **Estados/fechas/avisos:** Solicitada/retenida/reservada/liberada; expiración explícita; aviso.
- **Oportunidad comercial:** Operación comercial coordinada sin doble compromiso.

**I7 · Valoraciones**

- **Información:** Finalidad, comparables autorizados y supuestos de cálculo.
- **Acciones:** Preparar estimación; revisar evidencia; pedir valoración profesional.
- **Usuarios/compartición:** Propietario y profesional; comparables sin datos ajenos.
- **Documentación:** Informe, fuentes fechadas y limitaciones.
- **Registros/relaciones:** Valoración/revisión ↔ inmueble ↔ evidencia.
- **Motor transversal:** DOC; IA; GO; DEC.
- **Estados/fechas/avisos:** Borrador/revisada/presentada; fecha valor; aviso de revisión.
- **Oportunidad comercial:** Servicio profesional de orientación documentada.

**I8 · Documentación**

- **Información:** Faltantes, clasificación, vigencia y destinatarios permitidos.
- **Acciones:** Solicitar documento; revisar versión; preparar paquete autorizado.
- **Usuarios/compartición:** Agencia, propietario y asesores según finalidad.
- **Documentación:** Encargo, información registral y certificado energético.
- **Registros/relaciones:** Documento/revisión ↔ operación ↔ inmueble ↔ permiso.
- **Motor transversal:** DOC; ACC; GO; AGENDA.
- **Estados/fechas/avisos:** Pendiente/revisado/compartido/sustituido; vencimiento; aviso al responsable.
- **Oportunidad comercial:** Preparación del expediente sin sustituir verificación jurídica.

**I9 · Operaciones**

- **Información:** Compraventa/alquiler, hitos y partes acreditadas.
- **Acciones:** Coordinar pendientes; preparar cita; registrar hitos probados.
- **Usuarios/compartición:** Agencia y partes; asesores con acceso delimitado.
- **Documentación:** Condiciones, contratos y justificantes autorizados.
- **Registros/relaciones:** Operación ↔ inmueble ↔ partes ↔ documentos.
- **Motor transversal:** DEC; DOC; ACC; GO.
- **Estados/fechas/avisos:** Negociación/contrato acreditado/entrega; fechas probadas; pendientes.
- **Oportunidad comercial:** Continuidad desde interés hasta cierre documentado.

### S · Aseguradoras

**S1 · Riesgos e inmuebles**

- **Información:** Bien asegurado, uso declarado y evidencias disponibles.
- **Acciones:** Relacionar inmueble; revisar descripción; pedir datos faltantes.
- **Usuarios/compartición:** Asegurado y gestor; perito solo ámbito encargado.
- **Documentación:** Descripción del riesgo y antecedentes autorizados.
- **Registros/relaciones:** Riesgo ↔ inmueble ↔ asegurado ↔ póliza.
- **Motor transversal:** ESP; DOC; ACC; GO.
- **Estados/fechas/avisos:** Declarado/revisado; fecha evidencia; aviso de dato faltante.
- **Oportunidad comercial:** Expediente del riesgo con contexto espacial.

**S2 · Pólizas**

- **Información:** Coberturas documentadas, capitales, exclusiones y vigencia.
- **Acciones:** Incorporar revisión; consultar cláusula; solicitar aclaración.
- **Usuarios/compartición:** Tomador y gestor autorizado; reparador sin acceso integral.
- **Documentación:** Póliza, suplementos y recibos pertinentes.
- **Registros/relaciones:** Póliza/revisión ↔ riesgo ↔ partes ↔ siniestros.
- **Motor transversal:** DOC; ACC; GO; AGENDA.
- **Estados/fechas/avisos:** Documentada/pendiente verificar; vigencia; aviso configurable de revisión.
- **Oportunidad comercial:** Organización de pólizas sin declarar cobertura automática.

**S3 · Siniestros**

- **Información:** Hecho comunicado, fechas, daños y expediente asignado.
- **Acciones:** Preparar comunicación; aportar información; consultar tramitación.
- **Usuarios/compartición:** Asegurado y tramitador; terceros ven evidencia seleccionada.
- **Documentación:** Parte, acuse disponible y peticiones documentales.
- **Registros/relaciones:** Siniestro ↔ póliza ↔ riesgo ↔ actuaciones.
- **Motor transversal:** GO; DOC; ACC; DEC.
- **Estados/fechas/avisos:** Recibido/información pendiente/evaluación; plazos con fuente; avisos.
- **Oportunidad comercial:** Tramitación contextual y completitud del expediente.

**S4 · Peritaciones**

- **Información:** Objeto del encargo, hipótesis y comprobaciones pendientes.
- **Acciones:** Programar inspección; documentar valoración; presentar informe.
- **Usuarios/compartición:** Perito designado y partes autorizadas; sin aprobación económica implícita.
- **Documentación:** Encargo, informe/revisión, fotos y mediciones verificadas.
- **Registros/relaciones:** Peritación ↔ siniestro ↔ daños ↔ informe.
- **Motor transversal:** SERV; DOC; GO; DEC.
- **Estados/fechas/avisos:** Encargada/visitada/presentada/revisada; cita; aviso de aclaración.
- **Oportunidad comercial:** Servicio pericial con evidencia localizada.

**S5 · Daños y evidencias**

- **Información:** Daño observado, posición, fecha y procedencia.
- **Acciones:** Capturar original; relacionar vista; señalar incertidumbre.
- **Usuarios/compartición:** Asegurado, perito y ejecutor según daño autorizado.
- **Documentación:** Originales, inventario y pruebas de preexistencia.
- **Registros/relaciones:** Daño ↔ elemento/versión ↔ evidencia ↔ siniestro.
- **Motor transversal:** ESP; DOC; ACC.
- **Estados/fechas/avisos:** Capturada/revisada/no verificable; fecha origen; aviso de faltantes.
- **Oportunidad comercial:** Preparación de inventarios y documentación del daño.

**S6 · Reparaciones**

- **Información:** Alcance autorizado, acceso, materiales y resultado propuesto.
- **Acciones:** Preparar encargo; acordar cita; presentar reparación; comprobar.
- **Usuarios/compartición:** Tramitador, reparador y receptor; mínima documentación necesaria.
- **Documentación:** Autorización, presupuesto y evidencia antes/después.
- **Registros/relaciones:** Reparación ↔ daño ↔ orden ↔ comprobación.
- **Motor transversal:** GO; SERV; COMPRAS; DEC.
- **Estados/fechas/avisos:** Propuesta/aceptada/ejecutada declarada/revisada; citas; avisos al responsable.
- **Oportunidad comercial:** Red de reparaciones con aceptación documentada.

**S7 · Profesionales**

- **Información:** Identidad, oficio y alcance del encargo.
- **Acciones:** Seleccionar candidato; solicitar disponibilidad; preparar participación.
- **Usuarios/compartición:** Gestor y profesional; cada uno ve sus encargos.
- **Documentación:** Oferta, designación y acreditaciones pertinentes.
- **Registros/relaciones:** Parte GO ↔ participación ↔ siniestro/actuación.
- **Motor transversal:** CAT; ACC; SERV; GO.
- **Estados/fechas/avisos:** Candidato/designado/aceptado/revocado; vigencia; aviso de respuesta.
- **Oportunidad comercial:** Coordinación de gabinetes y oficios autorizados.

**S8 · Resoluciones e indemnizaciones**

- **Información:** Decisión, fundamento, importe y facultades del decisor.
- **Acciones:** Preparar propuesta; solicitar decisión; incorporar comprobante real.
- **Usuarios/compartición:** Asegurador autorizado decide; asegurado consulta su resolución.
- **Documentación:** Resolución/revisión, acuerdo y justificante de pago.
- **Registros/relaciones:** Decisión ↔ siniestro ↔ evidencia ↔ comprobante.
- **Motor transversal:** DEC; DOC; ACC; GO.
- **Estados/fechas/avisos:** Propuesta/decidida/discutida; pago acreditado separado; fechas probadas.
- **Oportunidad comercial:** Seguimiento comprensible de decisiones y discrepancias.

**S9 · Seguimiento y expediente**

- **Información:** Cronología, responsables, comunicaciones y pendientes.
- **Acciones:** Consultar historial; preparar recordatorio; solicitar revisión motivada.
- **Usuarios/compartición:** Participantes autorizados; paquete específico por destinatario.
- **Documentación:** Manifiesto documental y constancias disponibles.
- **Registros/relaciones:** Expediente ↔ versiones ↔ actuaciones ↔ decisiones.
- **Motor transversal:** GO; AGENDA; DOC; ACC.
- **Estados/fechas/avisos:** Abierto/seguimiento/cierre motivado; próxima revisión; aviso autorizado.
- **Oportunidad comercial:** Continuidad de atención sin prometer plazos universales.

### H · Hoteles y alojamientos

**H1 · Habitaciones**

- **Información:** Tipología, equipamiento y disponibilidad técnica declarada.
- **Acciones:** Abrir estancia; registrar revisión; proponer retirada del servicio.
- **Usuarios/compartición:** Pisos, mantenimiento y dirección; sin identidad del huésped.
- **Documentación:** Ficha técnica, inventario y fotos sin personas.
- **Registros/relaciones:** Habitación ↔ planta ↔ activos ↔ actuaciones.
- **Motor transversal:** ESP; GO; ACC; DOC.
- **Estados/fechas/avisos:** Disponible técnica/fuera de servicio; revisión; aviso recepción autorizado.
- **Oportunidad comercial:** Coordinación técnica vinculada a cada habitación.

**H2 · Zonas comunes**

- **Información:** Accesos, usos y elementos compartidos del establecimiento.
- **Acciones:** Inspeccionar zona; señalar defecto; coordinar intervención.
- **Usuarios/compartición:** Operaciones y equipos asignados; proveedor solo zona necesaria.
- **Documentación:** Planos, inventario y protocolos autorizados.
- **Registros/relaciones:** Zona ↔ elementos ↔ responsables ↔ actuaciones.
- **Motor transversal:** ESP; GO; AGENDA; ACC.
- **Estados/fechas/avisos:** Operativa/restricción declarada/en revisión; ventana trabajo; aviso responsable.
- **Oportunidad comercial:** Servicio integral para espacios compartidos.

**H3 · Instalaciones y equipos**

- **Información:** Sistema, serie, ubicación y zonas servidas.
- **Acciones:** Identificar equipo; consultar manual; solicitar revisión técnica.
- **Usuarios/compartición:** Mantenimiento e instalador; dirección ve resumen autorizado.
- **Documentación:** Manual, garantía y certificado pertinente.
- **Registros/relaciones:** Activo ↔ ubicación; sistema ↔ zonas servidas.
- **Motor transversal:** ESP; DOC; GO; ACC.
- **Estados/fechas/avisos:** Identificación pendiente/validada; revisión prevista; aviso mantenedor.
- **Oportunidad comercial:** Inventario mantenible y servicios de instalación.

**H4 · Limpieza y pisos**

- **Información:** Habitaciones/zonas asignadas y tareas del turno.
- **Acciones:** Aceptar tarea; registrar autocontrol; solicitar supervisión.
- **Usuarios/compartición:** Pisos y supervisor; mantenimiento recibe solo defecto relevante.
- **Documentación:** Checklist/revisión y evidencia necesaria sin datos personales.
- **Registros/relaciones:** Tarea ↔ turno ↔ habitación ↔ incidencia.
- **Motor transversal:** GO; AGENDA; ACC; DOC.
- **Estados/fechas/avisos:** Pendiente/en ejecución/presentada/revisada; turno; aviso supervisor.
- **Oportunidad comercial:** Coordinación de pisos con comprobación explícita.

**H5 · Mantenimiento**

- **Información:** Planes aprobados, periodicidad y recursos necesarios.
- **Acciones:** Programar revisión; preparar encargo; registrar resultado.
- **Usuarios/compartición:** Responsable y mantenedor autorizado; compras por alcance.
- **Documentación:** Plan, contrato y partes técnicos.
- **Registros/relaciones:** Plan ↔ activo ↔ actuación ↔ resultado.
- **Motor transversal:** GO; AGENDA; DOC; DEC.
- **Estados/fechas/avisos:** Prevista/programada/realizada declarada/verificada; vencimiento configurado; aviso.
- **Oportunidad comercial:** Mantenimiento recurrente por establecimiento o cartera.

**H6 · Incidencias**

- **Información:** Avería, habitación/zona y afectación declarada.
- **Acciones:** Comunicar; proponer atención; coordinar acceso; comprobar.
- **Usuarios/compartición:** Recepción, pisos, mantenimiento y revisor por función.
- **Documentación:** Aviso, fotos y resultado de intervención.
- **Registros/relaciones:** Incidencia ↔ estancia/activo ↔ actuación ↔ revisión.
- **Motor transversal:** ESP; GO; SERV; DEC.
- **Estados/fechas/avisos:** Roja/amarilla/verde según regla común; prioridad; avisos autorizados.
- **Oportunidad comercial:** Coordinación rápida de averías y recurrencias.

**H7 · Proveedores**

- **Información:** Especialidad, contrato y condiciones del establecimiento.
- **Acciones:** Preparar solicitud; comparar alcance; coordinar visita.
- **Usuarios/compartición:** Compras, dirección y proveedor; ofertas ajenas ocultas.
- **Documentación:** Contrato, oferta y condiciones de acceso.
- **Registros/relaciones:** Parte GO ↔ contrato ↔ servicio ↔ establecimiento.
- **Motor transversal:** CAT; ACC; SERV; DEC.
- **Estados/fechas/avisos:** Candidato/vigente/encargo aceptado; visita; aviso de vencimiento.
- **Oportunidad comercial:** Servicios profesionales para operadores y propietarios.

**H8 · Inspecciones y cumplimiento**

- **Información:** Requisitos identificados, fuente y evidencia exigida.
- **Acciones:** Preparar checklist; inspeccionar; solicitar dictamen competente.
- **Usuarios/compartición:** Responsable e inspector habilitado; resumen para dirección.
- **Documentación:** Norma/protocolo referenciado, informe y certificado.
- **Registros/relaciones:** Inspección ↔ requisito ↔ instalación ↔ hallazgo.
- **Motor transversal:** DOC; GO; AGENDA; DEC.
- **Estados/fechas/avisos:** Pendiente/conforme/no conforme/no verificable; fecha; aviso responsable.
- **Oportunidad comercial:** Preparación documental de inspecciones sin certificación automática.

**H9 · Reformas**

- **Información:** Alcance, fases y afección al funcionamiento.
- **Acciones:** Comparar alternativas; solicitar aprobación; coordinar cierre de zona.
- **Usuarios/compartición:** Propiedad, operador, técnico y contratista por cometido.
- **Documentación:** Proyecto, presupuesto, autorización y actas pertinentes.
- **Registros/relaciones:** Reforma ↔ zona ↔ contrato ↔ indisponibilidad técnica.
- **Motor transversal:** ESP; GO; DEC; AGENDA.
- **Estados/fechas/avisos:** Propuesta/aprobada/ejecución/recepción; fases; avisos a equipos afectados.
- **Oportunidad comercial:** Renovaciones coordinadas entre propiedad y explotación.

### F · Comunidades de propietarios

**F1 · Edificios**

- **Información:** Identificación, régimen y responsables vigentes.
- **Acciones:** Configurar estructura; relacionar gestor; consultar historial.
- **Usuarios/compartición:** Comunidad y administración; proveedor por encargo delimitado.
- **Documentación:** Título, estatutos y documentación pertinente.
- **Registros/relaciones:** Edificio ↔ comunidad ↔ participaciones temporales.
- **Motor transversal:** ESP; ACC; DOC; GO.
- **Estados/fechas/avisos:** Configuración/activo/retirado; cambios de representación; avisos.
- **Oportunidad comercial:** Continuidad del expediente al cambiar representantes.

**F2 · Zonas y elementos comunes**

- **Información:** Ubicación, uso y naturaleza común/privativa pendiente o acreditada.
- **Acciones:** Identificar elemento; relacionar instalación; pedir aclaración.
- **Usuarios/compartición:** Administración y técnico; propietarios según ámbito.
- **Documentación:** Plano, título y evidencia de identificación.
- **Registros/relaciones:** Elemento ↔ zona; instalación ↔ espacios servidos.
- **Motor transversal:** ESP; DOC; ACC.
- **Estados/fechas/avisos:** Identificado/pendiente verificar; fecha evidencia; aviso técnico.
- **Oportunidad comercial:** Inventario del edificio con límites claros.

**F3 · Propietarios y representación**

- **Información:** Relaciones temporales, domicilios autorizados y facultades acreditadas.
- **Acciones:** Proponer invitación; acreditar mandato; revocar acceso.
- **Usuarios/compartición:** Propietario y representante; datos ajenos restringidos.
- **Documentación:** Acreditación de representación y acuerdos pertinentes.
- **Registros/relaciones:** Parte GO ↔ unidad ↔ representación/vigencia.
- **Motor transversal:** ACC; DOC; GO.
- **Estados/fechas/avisos:** Pendiente/acreditada/caducada; vigencia; aviso al gestor.
- **Oportunidad comercial:** Acceso ordenado para comunidades y representantes.

**F4 · Mantenimiento**

- **Información:** Servicios, periodicidades aprobadas y responsables.
- **Acciones:** Preparar plan; solicitar visita; revisar resultado.
- **Usuarios/compartición:** Administrador, mantenedor y representante según facultades.
- **Documentación:** Contrato, plan y partes de mantenimiento.
- **Registros/relaciones:** Plan ↔ elemento ↔ proveedor ↔ actuación.
- **Motor transversal:** GO; AGENDA; DOC; DEC.
- **Estados/fechas/avisos:** Previsto/programado/presentado/verificado; próxima revisión; avisos.
- **Oportunidad comercial:** Coordinación recurrente de conservación del edificio.

**F5 · Averías**

- **Información:** Daño, afectación y urgencia a valorar.
- **Acciones:** Comunicar; activar protocolo autorizado; coordinar y comprobar.
- **Usuarios/compartición:** Administrador y oficio; presidencia informada según régimen.
- **Documentación:** Aviso, evidencia y comunicaciones de la actuación.
- **Registros/relaciones:** Incidencia ↔ elemento ↔ actuación ↔ revisión.
- **Motor transversal:** ESP; GO; SERV; DEC.
- **Estados/fechas/avisos:** Roja/amarilla/verde según regla común; urgencia; seguimiento humano.
- **Oportunidad comercial:** Gestión de averías sin junta previa universal.

**F6 · Proveedores**

- **Información:** Especialidad, contrato y obras/servicios asignados.
- **Acciones:** Preparar petición; revisar ofertas; proponer selección.
- **Usuarios/compartición:** Administración y decisor facultado; proveedor ve su oferta.
- **Documentación:** Oferta, contrato y acreditación pertinente.
- **Registros/relaciones:** Parte GO ↔ comunidad ↔ contrato ↔ encargo.
- **Motor transversal:** CAT; ACC; DOC; DEC.
- **Estados/fechas/avisos:** Candidato/revisado/contratado; vigencia; aviso de renovación.
- **Oportunidad comercial:** Servicios de conservación contratados por alcance.

**F7 · Presupuestos y acuerdos**

- **Información:** Ofertas comparables, competencia y decisión documentada.
- **Acciones:** Preparar comparación; solicitar decisión; incorporar acuerdo acreditado.
- **Usuarios/compartición:** Junta/presidencia/administración según atribución aplicable; acceso delimitado.
- **Documentación:** Ofertas, convocatoria, acta y delegaciones pertinentes.
- **Registros/relaciones:** Presupuesto/revisión ↔ actuación ↔ acuerdo ↔ facultad.
- **Motor transversal:** DEC; DOC; ACC; GO.
- **Estados/fechas/avisos:** Borrador/en decisión/acreditado; reunión/plazo aplicable; avisos.
- **Oportunidad comercial:** Preparación de acuerdos con alcance comprensible.

**F8 · Obras**

- **Información:** Actuación, financiación prevista y afectación a vecinos.
- **Acciones:** Preparar alcance; coordinar ejecución; registrar recepción y reservas.
- **Usuarios/compartición:** Representación competente, técnico y contratista; vecinos reciben información pertinente.
- **Documentación:** Proyecto, acuerdo/justificación y documentos de recepción.
- **Registros/relaciones:** Obra ↔ elementos ↔ autorización ↔ actuaciones.
- **Motor transversal:** ESP; GO; DEC; AGENDA.
- **Estados/fechas/avisos:** Propuesta/autorizada/ejecución/recepción; fases; avisos de acceso.
- **Oportunidad comercial:** Rehabilitación y mejoras con continuidad documental.

**F9 · Inspecciones y documentos**

- **Información:** Inspecciones, requisitos y versiones disponibles del edificio.
- **Acciones:** Preparar visita; revisar faltantes; compartir paquete autorizado.
- **Usuarios/compartición:** Inspector y administración; propietarios según finalidad.
- **Documentación:** Informe, certificado y libro del edificio pertinente.
- **Registros/relaciones:** Documento/revisión ↔ inspección ↔ elemento ↔ decisión.
- **Motor transversal:** DOC; ACC; AGENDA; GO.
- **Estados/fechas/avisos:** Pendiente/revisado/sustituido; vigencia acreditada; aviso responsable.
- **Oportunidad comercial:** Repositorio de conservación con revisión profesional.

### E · Empresas y centros

**E1 · Centros**

- **Información:** Sedes, uso y responsables por ubicación.
- **Acciones:** Configurar centro; relacionar equipos; abrir pendientes.
- **Usuarios/compartición:** Responsable de centro y FM; proveedores por encargo.
- **Documentación:** Plano, contrato y datos técnicos pertinentes.
- **Registros/relaciones:** Centro ↔ organización GO ↔ espacios ↔ responsables.
- **Motor transversal:** ESP; ACC; DOC; GO.
- **Estados/fechas/avisos:** Preparación/activo/retirado; vigencia; aviso al responsable.
- **Oportunidad comercial:** Gestión de inmuebles para organizaciones multisede.

**E2 · Instalaciones**

- **Información:** Sistemas, ubicación y zonas servidas.
- **Acciones:** Relacionar instalación; consultar manual; solicitar revisión.
- **Usuarios/compartición:** Mantenimiento e instalador; información limitada a su intervención.
- **Documentación:** Manual, proyecto y certificado pertinente.
- **Registros/relaciones:** Sistema ↔ activos ↔ zonas servidas.
- **Motor transversal:** ESP; DOC; ACC; GO.
- **Estados/fechas/avisos:** Identificada/pendiente verificar; revisión prevista; aviso mantenedor.
- **Oportunidad comercial:** Servicios técnicos con contexto de instalación.

**E3 · Equipamiento**

- **Información:** Activos, serie, emplazamiento y garantía documentada.
- **Acciones:** Inventariar; registrar traslado; preparar reparación o reposición.
- **Usuarios/compartición:** Custodio, mantenimiento y compras; proveedor por equipo.
- **Documentación:** Ficha, factura y garantía pertinente.
- **Registros/relaciones:** Activo ↔ ubicación/vigencia ↔ custodio ↔ actuaciones.
- **Motor transversal:** ESP; DOC; COMPRAS; ACC.
- **Estados/fechas/avisos:** Inventariado/en revisión/retirado; movimientos; aviso de garantía.
- **Oportunidad comercial:** Inventario mantenible y reposición autorizada.

**E4 · Mantenimiento**

- **Información:** Planes aprobados, tareas y recursos.
- **Acciones:** Programar; preparar encargo; presentar y revisar resultado.
- **Usuarios/compartición:** FM, ejecutor y revisor según cometido.
- **Documentación:** Plan, contrato y parte técnico.
- **Registros/relaciones:** Plan ↔ instalación/activo ↔ actuación ↔ resultado.
- **Motor transversal:** GO; AGENDA; DOC; DEC.
- **Estados/fechas/avisos:** Prevista/programada/presentada/verificada; vencimiento configurado; avisos.
- **Oportunidad comercial:** Coordinación recurrente por centros y activos.

**E5 · Seguridad y prevención**

- **Información:** Riesgo observado, protocolo y medidas autorizadas.
- **Acciones:** Comunicar riesgo; solicitar evaluación; seguir medida acordada.
- **Usuarios/compartición:** Prevención y responsables competentes; mínimo dato personal.
- **Documentación:** Evaluación, protocolo y evidencia pertinente.
- **Registros/relaciones:** Observación ↔ zona ↔ evaluación ↔ medida.
- **Motor transversal:** GO; DOC; ACC; DEC.
- **Estados/fechas/avisos:** Pendiente de evaluar/en seguimiento/revisada; fechas; escalado humano.
- **Oportunidad comercial:** Coordinación preventiva sin sustituir evaluación profesional.

**E6 · Incidencias**

- **Información:** Fallo, impacto y ubicación comprobada.
- **Acciones:** Registrar; coordinar intervención; presentar resultado; solicitar comprobación.
- **Usuarios/compartición:** Reportante, responsable y ejecutor limitado al alcance.
- **Documentación:** Aviso, fotos y evidencia del resultado.
- **Registros/relaciones:** Incidencia ↔ zona/activo ↔ actuación ↔ revisión.
- **Motor transversal:** ESP; GO; SERV; DEC.
- **Estados/fechas/avisos:** Roja/amarilla/verde según regla común; cita; avisos.
- **Oportunidad comercial:** Atención de incidencias entre sedes y proveedores.

**E7 · Proveedores**

- **Información:** Especialidad, cobertura y contrato vigente.
- **Acciones:** Preparar solicitud; revisar alcance; coordinar acceso.
- **Usuarios/compartición:** Compras, FM y proveedor; ofertas separadas.
- **Documentación:** Oferta, contrato y autorización de acceso.
- **Registros/relaciones:** Parte GO ↔ contrato ↔ centro ↔ encargo.
- **Motor transversal:** CAT; ACC; SERV; DEC.
- **Estados/fechas/avisos:** Candidato/seleccionado/aceptado; vigencia; aviso de revisión.
- **Oportunidad comercial:** Contratación contextual de servicios para centros.

**E8 · Inspecciones**

- **Información:** Requisito identificado, inspector y evidencia exigida.
- **Acciones:** Preparar checklist; inspeccionar; solicitar corrección y dictamen.
- **Usuarios/compartición:** Responsable, técnico e inspector por competencia.
- **Documentación:** Protocolo/norma referenciada, informe y certificado.
- **Registros/relaciones:** Inspección ↔ requisito ↔ instalación ↔ hallazgo.
- **Motor transversal:** DOC; GO; AGENDA; DEC.
- **Estados/fechas/avisos:** Pendiente/conforme/no conforme/no verificable; fecha; avisos.
- **Oportunidad comercial:** Preparación y seguimiento de inspecciones técnicas.

**E9 · Reformas y cambios**

- **Información:** Distribución observada, propuesta y afección al uso.
- **Acciones:** Comparar alternativas; pedir aprobación; coordinar intervención.
- **Usuarios/compartición:** Operaciones, prevención, propiedad y contratista por función.
- **Documentación:** Proyecto, presupuesto, autorización y planos revisados.
- **Registros/relaciones:** Cambio ↔ zona ↔ contrato ↔ versión resultante.
- **Motor transversal:** ESP; GO; DEC; AGENDA.
- **Estados/fechas/avisos:** Propuesta/aprobada/ejecución/revisada; fases; avisos a afectados.
- **Oportunidad comercial:** Adecuaciones de sedes con expediente continuo.

### U · Particulares

**U1 · Mis viviendas**

- **Información:** Espacios propios o de uso acreditado.
- **Acciones:** Crear vivienda; abrir expediente; preparar acceso delimitado.
- **Usuarios/compartición:** Usuario y convivientes autorizados; profesional por encargo.
- **Documentación:** Documentos pertinentes de uso y características.
- **Registros/relaciones:** Vivienda ↔ relación temporal ↔ usuario ↔ estancias.
- **Motor transversal:** ESP; ACC; DOC; GO.
- **Estados/fechas/avisos:** Borrador/activa/retirada; vigencia de acceso; aviso propio.
- **Oportunidad comercial:** Continuidad privada del hogar tras una entrega.

**U2 · Estancias**

- **Información:** Habitaciones, elementos y representaciones disponibles.
- **Acciones:** Abrir estancia; localizar elemento; señalar dato pendiente.
- **Usuarios/compartición:** Titular del espacio; técnico recibe solo ámbito necesario.
- **Documentación:** Plano, fotos y medidas contrastadas/estimadas diferenciadas.
- **Registros/relaciones:** Estancia ↔ vivienda ↔ elementos ↔ versiones.
- **Motor transversal:** ESP; DOC; ACC.
- **Estados/fechas/avisos:** Documentada/incompleta; fecha captura; aviso de revisión.
- **Oportunidad comercial:** Preparación visual de consultas y trabajos domésticos.

**U3 · Mis bienes**

- **Información:** Equipo, serie, ubicación y garantía aportada.
- **Acciones:** Registrar bien; trasladar; consultar manual; preparar reparación.
- **Usuarios/compartición:** Usuario; profesional recibe datos del bien encargado.
- **Documentación:** Factura, manual y garantía.
- **Registros/relaciones:** Bien ↔ ubicación/vigencia ↔ documentos ↔ actuaciones.
- **Motor transversal:** ESP; DOC; COMPRAS; GO.
- **Estados/fechas/avisos:** En uso/en revisión/retirado; garantía documentada; aviso.
- **Oportunidad comercial:** Mantenimiento y reposición contextual de bienes.

**U4 · Averías**

- **Información:** Problema observado, afectación y evidencia disponible.
- **Acciones:** Comunicar; proponer atención; coordinar acceso; comprobar.
- **Usuarios/compartición:** Usuario, propietario/inquilino y técnico según relación.
- **Documentación:** Fotos, aviso y comunicaciones pertinentes.
- **Registros/relaciones:** Incidencia ↔ elemento ↔ actuación ↔ revisión.
- **Motor transversal:** ESP; GO; SERV; DEC.
- **Estados/fechas/avisos:** Roja/amarilla/verde según regla común; urgencia; seguimiento humano.
- **Oportunidad comercial:** Acceso a atención doméstica desde el problema.

**U5 · Reparaciones**

- **Información:** Alcance acordado, profesional y presupuesto revisado.
- **Acciones:** Pedir oferta; aceptar encargo; presentar resultado; discrepar.
- **Usuarios/compartición:** Usuario y profesional; propietario según autorización aplicable.
- **Documentación:** Presupuesto, aceptación, factura y evidencia.
- **Registros/relaciones:** Reparación ↔ avería ↔ encargo ↔ comprobación.
- **Motor transversal:** GO; SERV; DOC; DEC.
- **Estados/fechas/avisos:** Propuesta/aceptada/presentada/revisada; cita; recordatorio.
- **Oportunidad comercial:** Servicios domésticos con alcance y revisión explícitos.

**U6 · Reformas**

- **Información:** Necesidad, alternativas y restricciones documentadas.
- **Acciones:** Preparar idea; consultar técnico; aprobar alcance; seguir ejecución.
- **Usuarios/compartición:** Usuario, técnico y contratista; comunidad cuando proceda.
- **Documentación:** Proyecto/memoria, presupuesto y autorizaciones pertinentes.
- **Registros/relaciones:** Reforma ↔ estancias ↔ contrato ↔ actuaciones.
- **Motor transversal:** ESP; VISUAL; GO; DEC.
- **Estados/fechas/avisos:** Idea/revisada/contratada/ejecución/recepción; fases; avisos.
- **Oportunidad comercial:** Reforma acompañada desde propuesta hasta comprobación.

**U7 · Profesionales**

- **Información:** Oficio, cobertura declarada y oferta pertinente.
- **Acciones:** Buscar candidato; solicitar disponibilidad; preparar encargo.
- **Usuarios/compartición:** Usuario y profesional; sin expediente doméstico completo.
- **Documentación:** Oferta, acreditación y condiciones fechadas.
- **Registros/relaciones:** Parte GO ↔ oferta ↔ necesidad ↔ encargo.
- **Motor transversal:** CAT; ACC; SERV; GO.
- **Estados/fechas/avisos:** Candidato/seleccionado/aceptado; disponibilidad propuesta; aviso propio.
- **Oportunidad comercial:** Descubrimiento contextual de servicios autorizados.

**U8 · Compras**

- **Información:** Necesidad, medidas compatibles y ofertas fechadas.
- **Acciones:** Preparar lista; comparar alcance; registrar adquisición acreditada.
- **Usuarios/compartición:** Usuario; compartir copia deliberada o acceso autorizado.
- **Documentación:** Oferta, ticket/factura y especificación.
- **Registros/relaciones:** Bien/elemento ↔ lista GO ↔ oferta ↔ comprobante.
- **Motor transversal:** COMPRAS; CAT; DOC; DEC.
- **Estados/fechas/avisos:** Lista preparada/compra declarada/acreditada; fecha oferta; aviso.
- **Oportunidad comercial:** Materiales y reposiciones vinculados a una necesidad.

**U9 · Documentos y garantías**

- **Información:** Versiones, procedencia y fechas documentadas.
- **Acciones:** Incorporar; buscar; preparar reclamación; compartir selección.
- **Usuarios/compartición:** Usuario y destinatario concreto con vigencia limitada.
- **Documentación:** Factura, manual, garantía y paquete de entrega.
- **Registros/relaciones:** Documento/revisión ↔ bien/obra ↔ reclamación.
- **Motor transversal:** DOC; ACC; GO; AGENDA.
- **Estados/fechas/avisos:** Pendiente/revisado/sustituido; fechas con fuente; avisos propios.
- **Oportunidad comercial:** Organización doméstica y continuidad de garantías.

### O · Otros sectores, configuración extensible

**O1 · Espacios**

- **Información:** Nodos y usos definidos por plantilla publicada.
- **Acciones:** Configurar estructura; abrir espacio; revisar clasificación.
- **Usuarios/compartición:** Titular y participantes acreditados; acceso por ámbito.
- **Documentación:** Plano y descripción específica del sector.
- **Registros/relaciones:** Espacio ↔ organización ↔ plantilla/revisión ↔ nodos.
- **Motor transversal:** ESP; ACC; DOC.
- **Estados/fechas/avisos:** Borrador/activo/retirado; revisión de plantilla; aviso gestor.
- **Oportunidad comercial:** Piloto sectorial sin duplicar identidad o motores.

**O2 · Activos**

- **Información:** Equipos y atributos necesarios para el sector.
- **Acciones:** Identificar; localizar; relacionar mantenimiento o reposición.
- **Usuarios/compartición:** Custodio y técnico; proveedor solo activo encargado.
- **Documentación:** Ficha, manual y garantía aplicables.
- **Registros/relaciones:** Activo ↔ ubicación ↔ sistema ↔ actuaciones.
- **Motor transversal:** ESP; DOC; GO.
- **Estados/fechas/avisos:** Pendiente/identificado/retirado; revisión prevista; aviso responsable.
- **Oportunidad comercial:** Inventario adaptado a la actividad del cliente.

**O3 · Actuaciones**

- **Información:** Objetivo, responsable y resultado esperado.
- **Acciones:** Proponer; solicitar aceptación; coordinar; presentar; revisar.
- **Usuarios/compartición:** Solicitante, ejecutor y revisor con ámbitos diferenciados.
- **Documentación:** Petición, encargo y evidencia del resultado.
- **Registros/relaciones:** Actuación ↔ espacio/activo ↔ GO ↔ decisión.
- **Motor transversal:** GO; DEC; AGENDA; DOC.
- **Estados/fechas/avisos:** Propuesta/aceptada/programada/presentada/revisada; fechas; avisos.
- **Oportunidad comercial:** Servicios específicos sobre un contrato común.

**O4 · Equipo**

- **Información:** Participantes, funciones y facultades acreditadas.
- **Acciones:** Proponer invitación; acreditar función; revisar o revocar acceso.
- **Usuarios/compartición:** Responsable autorizado; cada integrante ve su ámbito.
- **Documentación:** Designación, encargo y permisos pertinentes.
- **Registros/relaciones:** Parte GO ↔ participación ↔ ámbito/vigencia.
- **Motor transversal:** ACC; DOC; GO.
- **Estados/fechas/avisos:** Propuesta/aceptada/vigente/revocada; vigencia; aviso responsable.
- **Oportunidad comercial:** Coordinación de organizaciones y profesionales existentes.

**O5 · Proveedores**

- **Información:** Especialidades y condiciones relevantes del sector.
- **Acciones:** Buscar; pedir oferta; revisar alcance; preparar encargo.
- **Usuarios/compartición:** Compras/gestor y proveedor; información comercial separada.
- **Documentación:** Oferta, acreditación y contrato pertinente.
- **Registros/relaciones:** Parte GO ↔ catálogo/oferta ↔ encargo.
- **Motor transversal:** CAT; ACC; SERV; DEC.
- **Estados/fechas/avisos:** Candidato/seleccionado/aceptado; fecha oferta; aviso gestor.
- **Oportunidad comercial:** Red de servicios con requisitos sectoriales configurables.

**O6 · Documentos**

- **Información:** Tipos, versiones y destinatarios según finalidad.
- **Acciones:** Incorporar; revisar; preparar paquete; retirar recuperablemente.
- **Usuarios/compartición:** Autor y revisor; destinatarios expresos por objeto.
- **Documentación:** Originales y derivados con procedencia.
- **Registros/relaciones:** Documento/revisión ↔ espacio/expediente ↔ concesión de acceso.
- **Motor transversal:** DOC; ACC; DEC.
- **Estados/fechas/avisos:** Borrador/revisado/compartido/sustituido; vigencia; aviso responsable.
- **Oportunidad comercial:** Expediente sectorial sobre documentación común versionada.

**O7 · Inspecciones**

- **Información:** Checklist publicado, inspector y resultado verificable.
- **Acciones:** Iniciar; observar; pedir corrección; presentar dictamen.
- **Usuarios/compartición:** Inspector competente y responsables del ámbito.
- **Documentación:** Plantilla/revisión, informe y evidencias.
- **Registros/relaciones:** Inspección ↔ requisito ↔ activo/espacio ↔ actuación.
- **Motor transversal:** DOC; GO; DEC; AGENDA.
- **Estados/fechas/avisos:** Iniciada/presentada/revisada; no verificable explícito; fecha; avisos.
- **Oportunidad comercial:** Inspecciones adaptadas sin certificar por plantilla.

**O8 · Calendario y avisos**

- **Información:** Citas, actuaciones y vencimientos con fuente.
- **Acciones:** Proponer cita; confirmar cuando proceda; configurar recordatorio.
- **Usuarios/compartición:** Participantes autorizados; aviso no concede acceso.
- **Documentación:** Petición y constancia disponible de programación.
- **Registros/relaciones:** Evento ↔ actuación/servicio ↔ responsable ↔ fecha.
- **Motor transversal:** AGENDA; SERV; GO; ACC.
- **Estados/fechas/avisos:** Propuesta/confirmada/cancelada; zona horaria; avisos según permisos.
- **Oportunidad comercial:** Coordinación recurrente con preferencias de cada usuario.

**O9 · Gestión del sector**

- **Información:** Nombres, campos, roles propuestos y reglas publicadas.
- **Acciones:** Preparar configuración; revisar impacto; publicar versión autorizada.
- **Usuarios/compartición:** ADMIN configura; empresa acepta cambios; sin acceso universal.
- **Documentación:** Plantilla, diferencias y decisión de adopción.
- **Registros/relaciones:** Sector/subsector ↔ plantilla/revisión ↔ snapshot empresarial.
- **Motor transversal:** ESP/plantillas; ACC; DOC; DEC.
- **Estados/fechas/avisos:** Borrador/publicada/adoptada; fecha; aviso de cambio pendiente.
- **Oportunidad comercial:** Adaptación comercial validada sin habilitar cobros automáticamente.

## Configuración extensible y publicación

**G.** ADMIN prepara plantillas/subsectores versionados; la empresa conserva snapshot y personalizaciones. Publicar una plantilla no modifica históricos, cambia permisos ni activa cobros. Cada actualización presenta diferencias, impacto y decisión de adopción. Los campos y funciones habilitados dependen del cometido; estas 81 fichas son catálogo inicial, no un enum cerrado ni nueve motores. Cualquier autoridad persistente ausente pasa por el filtro Nelson C/D antes de desarrollo.

**Cobertura:** P1–P9, C1–C9, I1–I9, S1–S9, H1–H9, F1–F9, E1–E9, U1–U9 y O1–O9: **81 fichas, ocho campos por ficha**. Las oportunidades comerciales son hipótesis para entrevistas y pilotos; no tarifas, demanda medida ni activaciones.
