# 07 · Residencial Horizonte, comercialización, riesgos y plan de validación

**G — diseño funcional propuesto, todavía no construido ni validado por usuarios.** Este anexo no habilita mensajes, reservas, compras, firmas, contratos, cargos ni accesos a terceros. Todos los nombres, identificadores y escenarios siguientes son ficticios. Los importes de una futura demo deberán estar rotulados como ejemplos, separados de catálogos y ofertas reales.

## 1. Un solo conjunto de datos para seis recorridos

### Entidades y estructura

| Referencia ficticia | Contenido | Relaciones y reglas |
|---|---|---|
| RH-PROM | Promotora Horizonte Ejemplo | Titular del proyecto, no de la actividad privada futura de los compradores |
| RH-PROY | Residencial Horizonte | Dos edificios, obra por fases, comercialización mixta y zonas comunes |
| RH-A / RH-B | Edificios A y B | Cada uno con planta baja, primera y segunda; cubierta e instalaciones compartidas |
| RH-A-00 / RH-A-01 / RH-A-02 | Viviendas A: baja en obra; primera en personalización; segunda entregada | Estados distintos del mismo proceso; la disponibilidad comercial no se deduce del avance de obra |
| RH-B-00 / RH-B-01 / RH-B-02 | Viviendas B: baja disponible; primera reservada ficticiamente; segunda en inspección | Misma identidad por unidad, aunque dos agencias puedan mostrarla |
| RH-COM | Jardín, piscina, vestíbulo, accesos, ascensor e instalaciones comunes | No duplicar ascensor por planta; relaciones «sirve a» y expedientes de mantenimiento |
| RH-G01 / RH-T01 | Plaza de garaje y trastero | Unidades independientes vinculadas como anejos a A-01; paquete comercial y derechos explícitos |
| RH-OBRA | Contrato ficticio con Constructora Base Ejemplo | Obra y facultades por ámbito; subcontratas referenciadas a sus identidades GO |
| RH-OF-E / RH-OF-F / RH-OF-C | Empresas ejemplo de electricidad, fontanería y carpintería | Tres participantes con acceso solo a sus actuaciones, planos y evidencias necesarios |
| RH-TEC | Roles de arquitectura, dirección de ejecución y coordinación de seguridad | Personas ficticias denominadas por función; atribuciones distintas, no una cuenta compartida |
| RH-AG1 / RH-AG2 | Dos inmobiliarias ejemplo | Fichas comerciales comunes y carteras de interesados aisladas |
| RH-CLIENTE-1 / RH-CLIENTE-2 | Comprador ejemplo de A-01 y propietario ejemplo de A-02 | Cuentas de escenario, sin datos personales ni contacto real |
| RH-SUM | Proveedor ejemplo de acabados | Catálogo de prueba; sin stock, precios ni afiliación presentados como reales |

Cada vivienda tendrá salón, cocina, dormitorio, baño y terraza cuando lo indique su ficha. Los planos 2D y las representaciones 3D sencillas serán recursos propios generados para la demo y claramente ilustrativos. No reutilizar imágenes privadas de otras demostraciones ni viviendas reales. Las superficies y posiciones serán datos ficticios de diseño, sin presentarlos como levantamiento medido. Las imágenes externas solo se incorporarán tras registrar licencia y usos permitidos.

Los recorridos pueden situarse en momentos distintos de la misma promoción. Si se presentan fases simultáneas, entregar A-02 mientras existen trabajos en otras unidades exige definir la fase terminada y validar profesionalmente que su acceso, instalaciones y título aplicable permiten ese escenario. El estado visual no acredita ocupación ni entrega válida.

### Registros conectados

| Referencia | Registro | Relación compartida entre recorridos |
|---|---|---|
| RH-DOC-A01-R1 / R2 | Plano de A-01 con dos revisiones | La inspección conserva R1; una nueva revisión no mueve su punto sin correspondencia validada |
| RH-CAL-A01-R1 | Memoria de calidades y catálogo de acabados | La elección visual referencia grupo/opción/revisión, no copias de productos |
| RH-PERS-1 | Propuesta de acabado de A-01 | Pasa por viabilidad técnica y aprobación económica antes de contratación ficticia |
| RH-INS-B02 | Inspección de B-02 | Checklist versionado y tres incidencias con sus evidencias |
| RH-INC-R / Y / G | Puerta desajustada pendiente; fuga con actuación; remate comprobado | Rojo inicial; amarillo por actuación acreditada; verde por confirmación, no por inspeccionar |
| RH-GO-1 | Actuación de carpintería ligada a RH-INC-R | Responsable, destinatario, plazo, localización, versión y evidencia de ejecución diferenciados |
| RH-CITA-1 | Cita para revisar RH-GO-1 | Único calendario GO, con enlace a actuación e incidencia; cambiar fecha actualiza, no duplica |
| RH-PRES-1 | Presupuesto ficticio de una mejora | Cantidad, revisión, moneda, incluidos/extras, aprobación; no precio de GO ni oferta comercial real |
| RH-FASE-1 | Alcance ficticio de la fase terminada que incluye A-02 | Viviendas, accesos e instalaciones incluidos y trabajos excluidos, sin inferir final de toda la promoción |
| RH-CFO-1 / RH-REC-1 / RH-OCU-1 | Certificado final, recepción constructor–promotor/reservas y título de ocupación aplicable, todos ficticios | Documentos, fechas y ámbitos distintos; revisión profesional antes de convertir el escenario en plantilla real |
| RH-ENT-A02 | Entrega física/documental de A-02 | Paquete autorizado y observaciones enlazados a la fase y sus hitos; no contiene costes internos de promotora |
| RH-PV-A02 | Incidencia de posventa en A-02 | Conectada a entrega, elemento y documentación aplicables; no diagnostica responsabilidad legal |
| RH-RES-B00 | Solicitud de reserva comercial de B-00 | Prueba de conflicto entre agencias; sin contrato, cargo o reserva real |

La demo tendrá un modo de escenario separado de empresas reales. Un «envío» ficticio generará una evidencia **simulada y rotulada como tal**, sin llamar a terceros ni presentarla como recepción real del motor. El futuro piloto real solo avanzará estados según recibos auténticos. Los seis recorridos no deben implementarse como seis bases, seis motores o seis copias de la vivienda.

## 2. Recorridos de demostración

### A — Promotora: localizar y actuar

1. Abrir **Promociones → Residencial Horizonte → B-02**; consultar avance, plano vigente y señales de pendientes.
2. Abrir la puerta de RH-INC-R: ver problema y evidencia, seleccionar solución y responsable autorizado.
3. Preparar GO de revisión/reparación con contexto ya adjunto y confirmar su alcance. Regresar a seguimiento.

Si falta fecha o responsable, crear un pendiente para concretarlos; no una cita inventada. Preparar el compositor no cambia a amarillo. Solo una actuación concreta reconocida por el motor o la evidencia definida permite ese cambio. No declarar que una llamada se realizó porque se abrió el marcador. Acceso restringido a proyecto y facultades; los técnicos no ven automáticamente márgenes.

### B — Constructora: ejecutar y solicitar comprobación

1. Abrir RH-GO-1 recibido dentro del ámbito autorizado; consultar punto, plano y versión exacta.
2. Aceptar/proponer programación según contrato y aportar evidencia de ejecución en la misma actuación.
3. Solicitar comprobación; el revisor acepta o pide rectificación. La confirmación de resolución queda separada de certificación económica y pago.

Una replanificación actualiza la cita común y avisa a los participantes afectados; no borra el plazo anterior ni cambia todas las incidencias del proyecto. Si actúa una subcontrata distinta, revocar/limitar permisos anteriores sin perder historial. No autoaprobar un trabajo cuando la segregación de funciones lo prohíba.

### C — Inmobiliaria: mostrar y solicitar reserva

1. Consultar B-00 disponible con características, planos y precio ficticio autorizado para su canal.
2. Mostrar el recorrido ilustrativo o preparar visita con el motor de reservas cuando su contrato sea aplicable.
3. Solicitar reserva comercial ficticia. La segunda agencia recibe conflicto de disponibilidad, sin conocer el comprador de la primera.

La exclusividad debe confirmarse en servidor. Este control requiere la ampliación C identificada; la demo no demuestra concurrencia real antes de implementarla. Reserva, pago, contrato y entrega son hitos diferentes. Ningún agente descarga costes de obra, ofertas de otros canales o información de interesados ajenos.

### D — Comprador: personalización

1. Entrar directamente en A-01 y seleccionar un acabado en GO VISUAL sobre el elemento autorizado.
2. Comparar incluido/extra/especial, condiciones y presupuesto ficticio. Una opción fuera de fecha de corte o incompatible no figura como disponible.
3. Enviar propuesta para validación; consultar respuesta y siguientes pasos.

La elección visual y el precio deben quedar vinculados a revisión y destino. No sumar dos veces un grupo por repetir el elemento. La aprobación técnica, aprobación económica y contratación no se fusionan. El trabajo no pasa a la constructora como orden ejecutiva hasta las decisiones correspondientes. Si cambia plano, precio o catálogo, requiere nueva revisión del alcance afectado, conservando el snapshot anterior.

### E — Inspección: evidencia y cierre

1. Abrir checklist de B-02 y situar una observación en la versión examinada mediante el sistema existente de anclajes.
2. Crear RH-INC-R en rojo con evidencia y preparar actuación. La inspección puede completarse con incidencias abiertas.
3. Comprobar la reparación aportada y confirmar resolución cuando corresponda; comprobar actualización inmediata de punto, tarjeta y contador.

Una no conformidad técnica no se convierte automáticamente en reclamación indemnizable. Un elemento sin acceso o evidencia queda **no comprobado**, nunca conforme por omisión. En vídeo solo se usa el anclaje temporal/espacial realmente disponible; no simular puntos 3D persistentes. Se conserva compatibilidad con incidencias antiguas y su versión de representación.

### F — Entrega y posventa: continuidad sin invasión de privacidad

1. Abrir el paquete de A-02 y registrar observación sobre RH-PV-A02 desde la representación que el propietario tenga autorizada.
2. Promotora clasifica, solicita información si procede y propone profesional/cita. Comprador confirma acceso a su vivienda y se comparte únicamente el contexto necesario.
3. Profesional aporta resultado; comprador/revisor autorizado comprueba, confirma o discrepa. El expediente conserva intentos, evidencias y reaperturas.

Variantes obligatorias: defecto repetido, rechazo motivado, desacuerdo, falta de respuesta, vencimiento, cita fallida y sustitución del profesional. La evaluación de responsabilidad, garantía o indemnización la decide la función competente, no el color ni GO IA. La actividad doméstica posterior permanece privada. La recepción constructor–promotor, entrega de llaves, entrega documental y firma de documentos son hitos diferenciados.

Tres pasos es el objetivo de interacción habitual, no un permiso para omitir revisión técnica, aceptación o autorización económica. Los casos complejos muestran solo la siguiente decisión necesaria, con observaciones opcionales y datos ya transferidos al GO.

## 3. Criterios de aceptación antes del piloto real

| Prueba prevista | Evidencia necesaria para aprobar | Dependencia |
|---|---|---|
| Una identidad, varios papeles | Constructora/promotora en proyectos distintos, sin entidades duplicadas ni acceso cruzado | Identidad A; participación C |
| Jerarquía flexible | Garaje, jardín e instalación compartida sin duplicados ni ciclos | B/C |
| Rojo → amarillo → verde | Actuación acreditada, confirmación y sincronización; abrir/editar no cambia color | PR79 pendiente y reglas B |
| Reapertura y registros antiguos | Coordenadas, fotos e historial conservados; estado vigente coherente | Compatibilidad PR79, revisión B |
| Acción sin fecha/responsable | Aviso para completar; no cita o responsable ficticios | Avisos A/B; autoridad compartida C |
| Resultado de trabajo | Presentado, revisado, aceptado y certificado distinguibles | C+D |
| Reintento | Misma clave no duplica actuación, aviso, evento o solicitud de reserva | Idempotencia por autoridad C |
| Reserva concurrente | Solo una confirmación válida para B-00; datos de agencia aislados | C+D; no demostrado por fixture |
| Personalización | Corte, incompatibilidad, precio/revisión y aprobaciones independientes | PR74 y catálogo; B/C/D |
| Nueva revisión | Punto antiguo sigue en R1; no se migra sin correspondencia | A/B, documentación C |
| Compartición | API niega otro objeto/acción/fecha; sin recompartir por defecto | C; pruebas negativas de 06 |
| Entrega y privacidad | Paquete autorizado, revocación y separación de actividad posterior | C+D |
| Fallo/ausencia de servicio | No se comunica entrega o éxito sin recibo; reintento seguro | A/B/C según motor |
| Móvil | Campo visible, cierre de teclado, respuesta inmediata y botones en ambos laterales | Componentes comunes A/B; física pendiente |

Estos criterios son **un plan de pruebas**, no resultados ejecutados durante la investigación. No se han creado registros de Residencial Horizonte, probado sus permisos en una base ni efectuado comunicaciones. La documentación y las fuentes sí se revisan; las pruebas funcionales corresponderán a la fase autorizada.

## 4. Oportunidades comerciales y unidad de contratación

**G — hipótesis para validar con clientes.** Ingreso potencial para GO no equivale a ingreso aprobado, margen ni disposición a pagar demostrada. El coste tecnológico depende del uso y la fidelidad exigida, no solo de superficie.

| Sector | Unidad comercial a contrastar primero | Complementos posibles | Riesgo de la unidad |
|---|---|---|---|
| Promotoras | Promoción activa y viviendas/elementos gestionados | Inspección, personalización, entrega, posventa y usuarios externos autorizados | La promoción dura años; definir archivo, acceso comprador y cierre sin secuestrar documentación |
| Constructoras | Obra y volumen de actuaciones | Evidencias, revisión, subcontratas y documentación | Número de usuarios no representa complejidad ni coste de subcontrata |
| Inmobiliarias | Cartera activa e inmuebles publicados | Recorridos, visitas y coordinación comercial | No cobrar/publicar duplicados del mismo inmueble como si fueran otro activo |
| Aseguradoras | Expediente y volumen operativo | Inspección/evidencia, red reparadora y seguimiento | Separar gestión de expediente de decisión de cobertura y datos especialmente sensibles |
| Hoteles/alojamientos | Establecimiento, habitaciones y activos | Limpieza, mantenimiento e inspecciones | Estacionalidad, zonas comunes y acceso por turnos; no duplicar PMS |
| Comunidades | Edificio/comunidad y elementos comunes | Presupuestos, mantenimiento, inspecciones | La representación y aprobación de gasto no son una cuenta ADMIN global |
| Empresas | Centro/instalación y activos mantenibles | Actuaciones, auditoría operativa y reforma | Centros muy distintos; no confundir m² con riesgo o volumen de actividad |
| Particulares | Vivienda/espacio y servicios elegidos | Bienes, garantías, documentación y profesionales | Acceso privado y continuidad; distinguir servicios contratados a la promotora de los personales |
| Otros | Cartera de activos/proyecto adaptado | Motores transversales bajo configuración | No vender un flujo regulado sin validarlo en ese sector |

La superficie puede ser una variable secundaria para geometría/visualización, siempre que sea declarada o medida con origen conocido. No derivar m² comercialmente facturables de una reconstrucción sin calibrar. Estudiar módulo incluido en contratación profesional, independiente o complementario mediante permisos y contratación centrales; no activar modalidades por cambiar sector.

Separar cuatro magnitudes:

- **Coste tecnológico:** bytes originales y derivados retenidos, transferencia, operaciones, tiempo de procesamiento, consumo IA medido y observabilidad. Una tasa local de tiempo/bytes no demuestra coste facturado.
- **Coste operativo:** incorporación, revisión de datos, soporte, formación, atención de controversias y mantenimiento de plantillas.
- **Precio comercial:** decisión de dirección con impuestos, alcance, soporte y condiciones; no fórmula improvisada a partir del coste.
- **Ingreso potencial:** estimación de adopción y conversión a validar, no previsión garantizada.

Para afiliación, solicitudes a proveedores o contratación derivada: fuente/fecha de precio y disponibilidad, identidad del anunciante, atribución y aviso de remuneración. Un enlace comercial no altera el criterio técnico ni autoriza compras. API, licencia, contraparte, protección de datos, condiciones y gasto necesitan decisión previa. No se selecciona ni contrata proveedor durante el estudio. La propiedad tecnológica general de GO no se cede por conceder un territorio o un acuerdo sectorial.

## 5. Riesgos y controles prioritarios

| Riesgo | Consecuencia | Control propuesto y validación |
|---|---|---|
| Permisos por UI o JSON | Datos de otra empresa/comprador expuestos | Autoridad servidor, pruebas negativas, clasificación C y revisión Nelson |
| Confundir estado con aceptación | Trabajo o gasto falsamente aprobado | Ejes independientes, actor facultado, revisión y evidencia |
| Enlace no realmente revocado | Acceso posterior a documento restringido | Validar por uso o ventana de caducidad aprobada; no prometer invalidación instantánea |
| Duplicar reservas/órdenes | Compromisos incompatibles o compras repetidas | Transacción y claves de idempotencia; decisión comercial antes de ejecutar |
| Cambio de plano/plantilla | Incidencia o acta pierde significado | Snapshot, revisión y correspondencia validada; versión anterior recuperable |
| «Garantía» universal | Fechas o responsabilidad incorrectas | Régimen territorial, prueba de hitos y revisión profesional |
| Modelo atractivo sin fidelidad | Posiciones/medidas o superficies inventadas | Origen de evidencia, estimaciones visibles cuando proceda, no certificación métrica |
| Archivo de origen inseguro | Fuga, corrupción o coste excesivo | Validación de tipo/tamaño, derechos, cuarentena y límites; sin ejecutar contenido |
| IA con contexto excesivo | Filtración, recomendación o decisión errónea | Contexto mínimo, fuente, propuesta revisable, presupuesto y consentimiento central |
| Notificación no recibida | Visita fallida o plazo perdido | Estado real de entrega, alternativa autorizada y ausencia de garantía de urgencias |
| Integraciones comerciales inmaduras | Oferta, precio o disponibilidad falsos | No inventar; mostrar fuente/fecha y confirmar en autoridad correspondiente |
| Construir nueve ERP | Coste, duplicados y divergencias | Prioridad promotoras, motores únicos y catálogos/configuración versionados |
| Datos retenidos indefinidamente | Privacidad e incompatibilidad documental | Política por finalidad/régimen, bloqueo cuando proceda y revisión de conservación |
| Cambios concurrentes PC1/PC2/PC3 | Contratos incompatibles o pérdida de avances | Base/SHA, rama propia, responsables de archivos, PR coordinadas y pruebas de compatibilidad |

No se asignan probabilidades numéricas, puntuaciones de riesgo ni retornos económicos sin datos. Un piloto acotado debe decidir la prioridad de mitigaciones y aportar evidencia, no solo una valoración intuitiva.

## 6. Dependencias y fases propuestas

| Fase | Entregable concreto | Dependencias y puerta de salida |
|---|---|---|
| 0 · Esta investigación | Estudio, inventario, contratos conceptuales y demo diseñada | Validación explícita de lógica, alcance y Nelson; sin programación funcional |
| 1 · Base compartida | Contratos versionados, participaciones/permisos, evidencia de actuación y decisiones mínimas | Revisar PR79/74/76 sin integraciones ciegas; diseño C aprobado, migraciones DEV autorizadas y pruebas de aislamiento |
| 2 · Promotora operativa | Plano 2D → inspección → GO → ejecución → comprobación | Reutilizar calendario/avisos; piloto con actores reales, sin pagos ni firma automática; incidencias antiguas intactas |
| 3 · Comercialización y acabados | Disponibilidad compartida, propuesta de reserva, GO VISUAL y aprobación de cambios | Exclusividad y autoridad económica, catálogo/cotización real, límites de selección; no depender de reconstrucción fotográfica |
| 4 · Entrega y posventa | Paquete versionado, continuidad del propietario y reclamación trazable | Permisos/retención/licencias y revisión jurídica; recepción LOE separada de entrega al comprador |
| 5 · Expansión controlada | Plantilla de otro sector sobre los mismos contratos | Elegir un sector y medir adaptación; CAD/IFC/BCF solo tras adaptador y pruebas propios |

Dentro de cada fase: primero contrato y ejemplos → revisión cruzada → implementación pequeña → pruebas de autoridad/compatibilidad → prueba funcional y física → decisión de integrar. Una compilación no cierra un flujo empresarial. No fijar fechas, recursos o responsables obligatorios sin aceptar el alcance.

La futura modificación estructural seguirá el filtro de 04: justificar por qué los registros actuales no bastan; revisar alternativas; definir tablas/relaciones, autorización, versión y retención; preparar SQL autocontenido, cronológico y versionado en `artifacts/api-server/supabase/migrations/`; ensayar en DEV autorizado sin borrar históricos. Este documento no es autorización para ejecutar esa secuencia. No SQL manual ni acceso a producción.

### Reparto propuesto, no asignación automática

- **PC1:** mantener los contratos comunes y coordinar el piloto de promotoras, anclajes, aprobaciones y evidencia; no crear catálogos o chats propios.
- **PC2:** revisar como consumidor los contratos de catálogo, comparación, presupuestos y ejecución; aportar requisitos de sus sectores. Conserva sus tareas actuales y la propiedad de cambios concurrentes.
- **PC3:** revisar enlaces con GO, notas/recordatorios, voz y documentos desde su alcance ya autorizado. GO Imprimir necesita la confirmación específica vigente de Nelson; no reasignar ni arrancar esa línea por esta propuesta.
- **Nelson:** validar destino DEV, estructuras y autoridad servidor; coordinar decisiones de seguridad y futuras migraciones. Profesionales sectoriales validan significado, atribuciones, documentos y aceptación.

Cada contrato tendrá versión, propietario técnico y consumidores; cambios incompatibles se negocian antes de editar archivos compartidos. Trabajar desde `desarrollo`, con ramas independientes y PR a `desarrollo`. No utilizar MAIN como destino operativo ni actualizar otros puertos para probar el estudio. No integrar automáticamente una PR por ser dependencia.

## 7. Decisiones que deben validarse antes de programar

| Decisión | Categoría | Validación necesaria |
|---|---|---|
| Prioridad inicial inspección–actuación–comprobación–entrega–posventa | D | Propietario y promotora piloto; qué problema se mide primero |
| Nombres y alcance de las nueve entradas y 81 funciones | B+D | Propietario y representantes de sectores; agrupación visual sin botones vacíos |
| Titularidad contextual y participación multiempresa | C+D | Nelson y producto; identidad única, funciones/ámbitos y conflicto de roles |
| Facultades para aprobar técnica, gasto y resolución | C+D | Cada organización y profesionales; segregación y delegaciones verificables |
| Grado de evidencia para «en gestión», recepción y falta de respuesta | B/C+D | Motor GO y negocio; no convertir canal abierto en mensaje entregado |
| Revocación de archivos y ventana aceptable | C+D | Seguridad/Nelson; validar por uso o aceptar el límite explícito de URL firmada |
| Alcance contractual de reserva y exclusividad | C+D | Promotora, agencias y asesoría; no asimilar a servicio/cita existente |
| Acabados, cortes de obra y cambios de precio | B/C+D | Dirección técnica/comercial, catálogo y GO VISUAL; reglas y revisión |
| Recepción, entrega, firmas y paquete comprador | C+D | Técnicos/asesoría/cliente; actos diferentes, derechos y documentos territoriales |
| Posventa, rechazo, controversias, acceso y reapertura | B/C+D | Promotora/cliente/profesionales; ninguna decisión jurídica automática |
| Retención, licencia de planos y datos personales | C+D | Responsable de tratamiento/asesoría; finalidades y derechos, no archivo eterno |
| Precios, contratos de módulos, APIs/afiliación e IA | D | Propietario/Nelson; presupuesto y autorización separados de diseño |
| Integración de PR y secuencia PC1/PC2/PC3 | B/C+D | Coordinación técnica; versión exacta, consumidores, pruebas y límites de cada cambio |
| Criterios de éxito del piloto | D | Usuarios reales; tiempos, errores, accesibilidad y coste medido antes/después |

La validación de este documento no autoriza implícitamente todas las ampliaciones C ni gastos, integraciones o activación comercial. Debe señalarse qué fase y decisiones se aprueban. Lo no validado permanece propuesto.

## 8. Fuentes, método y límites de entrega

Las fuentes primarias se citan junto a los hechos en [02](02-promotoras.md), [03](03-sectores.md) y [06](06-arquitectura-permisos.md); los enlaces de código de [04](04-motores-y-dependencias.md) fijan revisión exacta. La consulta tiene fecha de corte 4/12/2026. BOE/administraciones se utilizan para obligaciones dentro de su ámbito; asociaciones y guías para prácticas; documentación de fabricantes para capacidades declaradas y límites de sus productos. No se han copiado sus diseños ni utilizado información privada.

El [registro de fuentes y verificación](08-fuentes-y-validacion.md) reúne enlaces externos, distingue repositorio de documentación pública y recoge los controles documentales de esta entrega. Las conclusiones no equivalen a entrevistas empresariales, auditoría jurídica, certificación técnica ni validación comercial. Una fuente inaccesible no se cita como leída; no se reemplaza una duda con una norma inventada. La disponibilidad de una guía no demuestra frecuencia estadística de una práctica.

No se ha programado el selector sectorial, creado la demo, llamado a GO IA de pago, recuperado material privado, conectado una API comercial, ejecutado pruebas de negocio ni migrado datos durante esta fase. Se conserva el trabajo existente. La siguiente acción será revisar el estudio y su alcance; no iniciar automáticamente funcionalidades o tarjetas.
