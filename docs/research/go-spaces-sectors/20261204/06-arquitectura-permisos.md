# 06 · Arquitectura transversal, contratos funcionales y permisos

**G — diseño propuesto para validación. No es esquema de BD, API instalada ni permiso otorgado.** Se apoya en el inventario real del [anexo 04](04-motores-y-dependencias.md). «Común» significa implementarlo/reutilizarlo una sola vez cuando se autorice, no afirmar que hoy esté todo conectado.

## 1. Modelo de relaciones

### Identidades, funciones y espacios

- **Parte GO:** usuario, profesional o empresa canónicos. No volver a crear una constructora como proveedor y otra vez como contratista. Las deduplicaciones inciertas se revisan; nunca fusionar por coincidencia de nombre.
- **Participación:** relación entre parte, proyecto/espacio, función, alcance, fechas y facultades. Una empresa puede ser promotora en una promoción y constructora en otra. La función comercial no determina automáticamente responsabilidad legal ni acceso técnico.
- **Proyecto/expediente:** contexto de colaboración, contrato y objetivos. Una promoción, una obra, una explotación hotelera y un expediente de seguro pueden referirse al mismo inmueble sin ser el mismo proceso ni compartir todos los datos.
- **Nodo espacial:** parcela, bloque, planta, unidad, estancia, elemento, instalación o zona. La plantilla residencial propone Promoción → Bloque → Planta → Vivienda → Estancia → Elemento. Se pueden omitir niveles y definir tipos adicionales.
- **Contención principal acíclica** para navegación; relaciones adicionales tipadas para «sirve a», «comparte instalación», «anejado a», «afecta a» o «conecta con». Un ascensor sirve varias plantas sin duplicarlo dentro de cada una. Una plaza y un trastero conservan identidad propia aunque se comercialicen con una vivienda. No usar la jerarquía física como única frontera de seguridad.
- **Representación/versionado:** plano, imagen, vídeo, malla, panorama u otro recurso que representa un nodo. No duplicar el inmueble por tener dos planos. El cambio de fichero no mueve automáticamente las incidencias.
- **Elemento y activo mantenible:** diferenciar una puerta geométrica de su producto, equipo instalado, número de serie, garantía y plan de mantenimiento. Su conexión puede estar pendiente sin inventar referencias.

La empresa promotora es la entidad titular del contexto, no un objeto físico. Las zonas comunes pueden tener responsables distintos antes y después de constituir la comunidad; ese cambio se registra como relación temporal, sin reescribir decisiones anteriores.

### Mapa lógico propuesto

Los enlaces representan referencias, no copias de empresas, calendarios o catálogos. Las capacidades C todavía requieren validación; este diagrama no describe una base ya instalada.

```mermaid
flowchart TD
  Parte[Identidad GO] --> Participacion[Participacion por ambito y vigencia]
  Participacion --> Contexto[Proyecto o expediente]
  Contexto --> Nodo[Nodo espacial]
  Nodo --> Version[Representacion y version]
  Version --> Anclaje[Anclaje con evidencia]
  Anclaje --> Incidencia[Incidencia o necesidad localizada]
  Incidencia --> GO[Actuacion mediante motor GO]
  GO --> Evidencia[Resultado y evidencias reales]
  GO --> Calendario[Calendario y avisos comunes]
  GO --> Decision[Revision y decision autorizada]
  Nodo --> Documentos[Documentos y activos referenciados]
  Incidencia --> Catalogo[Catalogo GO y GO VISUAL]
```

### Relaciones contractuales, técnicas, operativas e informativas

| Relación | Ejemplo | Autoridad que debe registrarse | Lo que no se deduce |
|---|---|---|---|
| Contractual | Promotora–constructora; contratista–subcontrata | Partes, ámbito, documento/revisión, vigencia y facultades | Ser contacto no demuestra contrato |
| Técnica | Dirección facultativa–obra; perito–expediente | Designación/competencia y alcance del encargo | Asignación operativa no habilita firma técnica |
| Operativa | Actuación asignada a instalador | Aceptación/encargo, responsable, destinatario y permisos de ejecución | Marcar finalizada no acredita aceptación |
| Comercial | Promotora–agencia; comprador–vivienda | Mandato/canal, unidad, condiciones autorizadas y alcance de datos | Acceso al plano no permite reservar ni cambiar precio |
| Informativa | Comprador recibe manual; proveedor recibe especificación | Finalidad, destinatario, versión y constancia disponible | Abrir canal no demuestra entrega ni lectura |

## 2. Contratos conceptuales reutilizables para PC1, PC2 y PC3

Son contratos de **significado y autoridad**, no instrucciones SQL. Identificadores estables y referencias a los registros GO; no URLs privadas, claves o IDs de infraestructura en código. Fechas distinguen instante con zona y fecha civil sin desplazamiento horario.

| Contrato | Datos mínimos y referencias | Operaciones propuestas y condiciones | Dependencia Nelson |
|---|---|---|---|
| Contexto espacial | ID, titular GO, tipo de nodo, relación de contención, revisión, país/régimen, responsables | Crear/relacionar/versionar; impedir ciclos; no transferir propiedad por mover un nodo | B/C: evaluar alcance del registro actual; grafo compartido y aislamiento C |
| Participación | Parte GO, organización, proyecto/ámbitos, funciones, permisos, vigencia, referencia de designación | Invitar/aceptar/suspender/revocar; comprobar autoridad en cada operación | C+D: identidad existente se reutiliza, relación empresarial no se inventa |
| Actuación localizada | ID, origen/espacio/versión/anclaje, GO vinculado, responsable, destinatario, objetivo, fechas, estado, evidencias | Proponer, encargar, aceptar, programar, ejecutar, presentar resultado, revisar; clave de idempotencia | B+C: GO existente; ampliación persistente para ejecución y aceptación compartidas |
| Solicitud de aprobación | Objeto/revisión exacta, solicitante, decisores, competencia, secuencia/quórum, plazo, decisión y motivo | Solicitar/aprobar/rechazar/solicitar cambios/retirar; bloquear aprobación de revisión obsoleta | C+D: no reducir a un campo booleano o reacción de chat |
| Inspección | Ámbito, plantilla/versionado, inspector, requisitos, observaciones, evidencias e incidencias referenciadas | Iniciar, guardar, completar, enviar a revisión; incumplimiento genera propuesta de actuación | B/C: reutilizar plantillas; expediente y poderes de revisión nuevos |
| Documento/versiones | ID, autor/origen, versión, hash, tipo, clasificación, nodo/expediente, vigencia, relaciones, derechos | Incorporar, revisar, publicar, sustituir, exportar, retirar recuperablemente; congelar lo aceptado | B/C: archivos actuales; repositorio versionado/decisiones multiempresa C |
| Personalización | Unidad/elemento, versión GO VISUAL, opciones/ofertas, incluido/extra/especial, fecha de corte y decisiones | Proponer, validar técnica/precio, aprobar, contratar, solicitar, recibir, instalar, comprobar | B+C+D: reutilizar GO VISUAL y catálogo; no es una cotización real ya conectada |
| Reserva comercial de unidad | Unidad única, interesado autorizado, canal, revisión/oferta, vencimiento, condición y decisión | Preparar solicitud/retener provisionalmente/confirmar/liberar; exclusividad transaccional | C+D: adapter al motor existente; reservar una mesa no cubre compraventa |
| Entrega | Ámbito, partes, cita, versiones documentales, inventario/llaves, observaciones, evidencias, aceptación parcial | Preparar/revisar/entregar/observar/rectificar; compartir paquete autorizado | C+D: separar recepción constructor–promotor, entrega física al comprador, documental y aceptación operativa |
| Posventa/garantía | Incidencia existente, activo/unidad, fechas probadas, garantía/documento, expediente y dictámenes | Comunicar, clasificar, pedir información, coordinar, reparar, comprobar, discrepar, reabrir | B+C+D: estados operativos no resuelven cobertura o responsabilidad |
| Acceso compartido | Concedente, destinatario GO, finalidad, objetos/versiones, acciones permitidas, máscara de datos, caducidad/revocación | Emitir/usar/revisar/revocar; descarga con permiso actual y constancia; sin recompartir por defecto | C+D: patrón revocable, sin ampliar objetos, acciones ni vigencia respecto de la concesión original |
| Resultado de ejecución | GO/acción, referencia del motor, nivel de evidencia, instante, resultado, actor y causa | Distinguir preparado/registrado/iniciado/entregado/aceptado/realizado/verificado | B/C: según recibos existentes, nunca éxito simulado |

Cada contrato debe poder indicar `no consta` o `pendiente de validación`; no rellenar responsables, precios o mediciones por inferencia. Las operaciones económicas tendrán comprobación de servidor, moneda, revisión, autorización expresa y comprobante real cuando corresponda.

## 3. Estados que no se pueden fusionar

| Objeto | Ciclo propuesto | Regla de transición |
|---|---|---|
| Incidencia | Pendiente roja → En gestión amarilla → Solucionada verde; reapertura | Alta siempre roja. Actuación concreta confirmada para amarillo. Confirmación expresa del actor autorizado para verde. Abrir/editar/asignar responsable/consultar solución no basta |
| Actuación | Propuesta → encargada → aceptada por ejecutor → programada → en ejecución → resultado presentado → revisada → aceptada/rectificación | Aceptación del resultado y cierre operativo son decisiones; no una equivalencia con estado de incidencia |
| Control técnico | Sin revisar → comprobado conforme/no conforme/no verificable | Revisión con competencia y evidencia de la versión; «no verificable» no equivale a conforme |
| Certificación económica | Borrador → revisada → presentada → aprobada/rechazada → facturada → pago acreditado | Cantidades/precios/periodo/firmantes autorizados. No inferir pago de aceptación |
| Unidad comercial | No publicable → disponible → retención provisional → reservada → contrato acreditado/vendida → entregada | Oferta vigente, exclusividad y liberación controladas. «Vendida» requiere evidencia definida; no mero interés |
| Elección de acabado | Incluido u opcional → propuesta → viable técnicamente → presupuesto revisado → aprobada → contratada → solicitada → recibida → instalada → comprobada | Cada transición conserva condiciones, cantidades y versión, sin convertir elección en pedido |
| Entrega | Preparación → revisión → cita confirmada → realizada con/sin observaciones → documentación pendiente/completa | La vivienda puede tener entrega física y documentación todavía pendiente; no cierre engañoso |
| Expediente de reclamación | Recibido → información pendiente → evaluación → propuesta → acuerdo/desacuerdo → seguimiento/cierre motivado | Responsable profesional decide admisión/alcance; no garantía decidida por IA |

Una incidencia rechazada justificadamente por un interviniente conserva el rechazo y su motivo en el expediente; no pasa a verde por ello. Puede seguir en revisión/desacuerdo, retirar el solicitante su petición o escalarse según protocolo. No eliminar la evidencia ni inventar «resuelta» para mejorar métricas.

La reapertura conserva la resolución previa en el historial; la situación vigente depende de actuaciones realmente activas. No usar una reparación antigua como prueba de gestión actual ni una conversación como aceptación. Alarmas operativas y plazos jurídicos se modelan separados, con fuente de fecha y revisión profesional.

La recepción constructor–promotor de la LOE es un hito propio: partes, certificado final, reservas, subsanación y comunicaciones. No se infiere de la aceptación operativa ni de entregar llaves al comprador. Véase el régimen y sus límites en el [anexo 02](02-promotoras.md).

## 4. Permisos: propuesta completa por acción y ámbito

**No es habilitación de roles.** Denegación por defecto, mínimo privilegio y servidor como autoridad. Acciones: V ver; C crear; E editar; A asignar; S compartir; P aprobar; R rechazar; F confirmar resolución; D descargar; X retirar/solicitar eliminación; H consultar historial. Todos los derechos se limitan a su ámbito y clasificación documental. X nunca significa borrar originales en cascada.

| Perfil contextual | Derechos propuestos | Ámbito visible/terceros | Aprobación, resolución y restricciones |
|---|---|---|---|
| Dirección de promotora | V C E A S P R F D X H | Promociones asignadas; intercambios seleccionados | P económico/comercial solo dentro de delegación; F interna o sobre resultado que deba aceptar, no suplantar comprador |
| Técnico/posventa de promotora | V C E A S R D H; P/F delegados | Expedientes y zonas asignados, comprador relacionado | No acceder a todo margen o cartera; decisiones técnicas con competencia |
| Dirección/jefatura de constructora | V C E A S D H; P/R de su subcadena | Obra y contratistas asignados | Presenta ejecución/certificación; no autoaprueba lo que exige aceptación de promotora/DF |
| Subcontrata/profesional | V C E D H; A interno delegado | Solo actuación/elementos/documentos necesarios | Aceptar encargo, programar/proponer citas y aportar resultado; no cerrar unilateralmente aceptación del cliente |
| Arquitecto/dirección de obra | V C E S P R D H | Proyecto/obra y revisiones técnicas designadas | P técnica según designación, no pago ni decisión comercial implícita |
| Dirección de ejecución/arquitecto técnico | V C E S P R D H | Controles, mediciones y certificaciones de su cometido | Decisiones dentro de atribuciones; no sustituir otras firmas requeridas |
| Coordinación de seguridad | V C E A S P R D H dentro de cometido | Riesgos, coordinación y documentación necesaria | P del plan de seguridad y sus modificaciones en el supuesto aplicable; en obra pública decide la Administración con informe. No autoridad general de obra |
| Ingeniería/instalador habilitado | V C E S D H; P técnico designado | Instalación, pruebas y documentación del encargo | Conformidad/certificado solo de trabajo y competencia acreditados |
| Proveedor | V C E D H propios | Pedido/especificación autorizada y entregas propias | No costes de competidores, viviendas ajenas o identidad de compradores sin necesidad |
| Inmobiliaria/agente | V C E S D H de canal; A delegado | Fichas comerciales autorizadas e interesados propios | No costes/márgenes internos ni datos de otra agencia; propone reserva, no la confirma sin autoridad |
| Comprador futuro | V C E S D H propios; P de elección/presupuesto propio | Su unidad, propuestas y paquete comercial/documental autorizado | No revisar técnicamente estructura; no unidades/clientes ajenos. F en comprobación que le corresponda |
| Propietario tras entrega | V C E A S P R F D X H de su espacio privado | Su vivienda/actuaciones y documentos recibidos | Nueva actividad privada no vuelve a promotora por defecto; no puede borrar historiales ajenos legítimos |
| Comunidad/representante | V C E A S P R F D H según mandato | Elementos comunes y decisiones autorizadas | Poderes de junta/presidencia/administración no intercambiables; régimen territorial y urgencias |
| Administrador de fincas | V C E A S D H; P/R/F por atribución legal o delegación aplicable | Comunidades y encargos concretos | Facultades urgentes y comunicación según régimen; custodia no implica aprobación ilimitada de gasto ni acceso cruzado a viviendas |
| Aseguradora/gestor de siniestro | V C E A S P R D H del expediente | Póliza/siniestro y evidencias autorizadas | Cobertura/indemnización con reglas y profesionales validados; no diario privado del hogar |
| Perito | V C E S D H; P técnico del informe | Daño y encargo pericial | Peritar no autoriza reparar/pagar o decidir toda cobertura |
| Responsable hotel/empresa | V C E A S P R F D X H delegados | Centro/establecimiento/instalación | Separar seguridad, mantenimiento y datos de clientes/empleados; poderes económicos limitados |
| Personal de limpieza/mantenimiento | V C E D H limitados; F solo autocontrol | Habitaciones/zonas/tareas del turno o encargo | No acceso a documentación personal de huéspedes ni al historial privado no necesario |
| ADMIN de plataforma | Configurar plantillas/contratación; metadatos operativos autorizados | Ningún acceso universal automático a documentos de clientes | Soporte excepcional justificado, temporal y auditado. No actuar como promotor, comprador o técnico |

Un usuario puede tener varios perfiles por distintos ámbitos, pero no agregarlos en un permiso global indistinto. Un límite explícito del objeto prevalece sobre una concesión general; ampliar privilegios exige un proceso autorizado, no elegir otro sector en la UI. La herencia de permisos no debe revelar una vivienda privada por pertenecer a un bloque compartido.

Compartir nunca amplía acciones, objetos ni vigencia respecto de la facultad del concedente y la autorización original; S no concede recompartición automática. La aprobación del plan de seguridad debe seguir el supuesto de los arts. 7 y 9 del [RD 1627/1997](https://www.boe.es/buscar/act.php?id=BOE-A-1997-22614); las facultades urgentes del administrador se contrastan con el régimen aplicable y el art. 20.c de la [LPH](https://www.boe.es/buscar/act.php?id=BOE-A-1960-10906).

### Pruebas negativas obligatorias de la futura implementación

1. Agencia A no consulta ni descarga un interesado de B, aunque ambas accedan al mismo plano comercial.
2. Comprador A cambia el ID de unidad o versión en URL y recibe denegación, sin revelar existencia/datos.
3. Profesional con encargo en un baño no descarga el expediente contractual de la promoción.
4. Permiso caducado o revocado impide nuevas operaciones y nueva emisión de enlaces. La URL firmada actual puede seguir válida hasta 300 segundos: exigir validación por uso como dependencia C, o acordar explícitamente esa ventana; no anunciar revocación instantánea de un enlace ya emitido.
5. Usuario que puede subir evidencia no puede aprobar su propia certificación cuando se exige segregación.
6. Mover un nodo a otro edificio no amplía automáticamente accesos.
7. Recibir una notificación no concede acceso permanente; al abrir se revalida.
8. Cambiar de empresa/sesión durante una operación descarta la respuesta visual cruzada, conserva auditoría y no reutiliza credenciales.
9. Un destinatario sin GO recibe solo un canal/invitación autorizados; no se crea una identidad contractual por un teléfono.
10. ADMIN global sin acceso de soporte no obtiene contenido privado por omitir la selección de empresa.
11. Agencia o comprador no recomparten documentos ni prolongan acceso por encima de su concesión original, aunque tengan S en otro ámbito.

## 5. Documentación, evidencias y continuidad

Categorías mínimas: pública/comercial; técnica de proyecto; obra/seguridad restringida; económica interna; contractual de una contraparte; personal; evidencias de actuación; paquete de entrega/mantenimiento. El tipo de documento no basta: el permiso depende de objeto, destinatario y finalidad. Publicar una memoria comercial no publica la oferta del constructor ni fotos con datos personales.

Propuesta de circuito: documento incorporado → borrador → revisión → aprobado para una finalidad → compartido/publicado en ese ámbito → sustituido/conservado. Hash e ID identifican la versión presentada; no prueban lectura. Los registros de acceso y la aceptación son evidencias distintas. Una aceptación se vincula a esa revisión y no se actualiza al reemplazar el PDF. Auditoría distingue autor, editor, revisores y decisión. Firmas formales requieren servicio y evaluación jurídica propios; el log de GO no se anuncia como firma cualificada.

En entrega se crea un **manifiesto de paquete** con versiones autorizadas, inventario, observaciones y derechos del receptor. No se clona indiscriminadamente la empresa. El propietario puede reutilizar la representación recibida dentro de los derechos y licencias del paquete y crear su actividad privada separada; recibir un plano no autoriza cualquier transformación o distribución. La promotora conserva el expediente que legítimamente deba conservar; la conservación no le concede lectura de reformas, compras o seguros posteriores privados. Propietarios sucesivos, arrendatarios y comunidad requieren relaciones temporales diferenciadas.

La reutilización de planos/modelos debe comprobar los derechos de autor y facultades de explotación aplicables, sin presumir cesión total. [TRLPI, arts. 10 y 17](https://www.boe.es/buscar/act.php?id=BOE-A-1996-8930).

La AEPD exige diseñar la accesibilidad y minimización por defecto; el papel de cada participante en protección de datos debe determinarse por tratamiento. La comunidad y su administrador no se convierten en responsables indistintos por usar una plataforma. Estas conclusiones legales se limitan a esa distinción; las políticas concretas anteriores son G. [AEPD: privacidad desde diseño](https://www.aepd.es/preguntas-frecuentes/2-tus-obligaciones-como-responsable-del-tratamiento/9-analisis-de-riesgos/FAQ-0224-que-es-la-proteccion-de-datos-desde-el-diseno-y-por-defecto), [AEPD: administración de fincas](https://www.aepd.es/guias/guia-administradores-fincas.pdf).

Conservación/borrado: tabla de plazos por clase documental/finalidad/régimen, bloqueo por litigio cuando corresponda y revisión de necesidad. «Recuperable» no significa retener indefinidamente datos personales. Retirada visual, derecho de supresión y conservación probatoria son operaciones distintas. Descargas ya realizadas no se borran mágicamente al revocar; la interfaz debe explicarlo en el contexto de compartir.

## 6. Formatos, fidelidad e interoperabilidad

| Representación | Hecho de GO auditado / capacidad actual | Propuesta y condición |
|---|---|---|
| Plano en imagen/fotografía | Referencias privadas y visualización; proyección UV en RAMA PR79, no integrada en la base auditada | No inferir metros; escalado contain y página/versiones explícitos |
| PDF | Documentación e importación; visualización según plataforma | No es CAD ni geometría. Para anclar sobre página: límites de página, número, zoom y desplazamiento comprobados |
| GLB/malla y maqueta | Visores y anclaje en geometría disponible, vivienda ilustrativa y modelos preservados | No atribuir precisión medida a geometría estimada; proteger versiones de incidencias |
| glTF/compresión/texturas | Contratos/importación en distintos grados; no compatibilidad universal demostrada | Ensayar fichero, recursos referenciados, decodificadores, licencias y memoria antes de ofrecer soporte |
| Panorámica/gaussianas | Trabajo parcial de visualización y contratos | Una apariencia fotográfica no da superficie para raycast; geometría auxiliar solo alineada/verificada |
| Vídeo | Captura/cola privada y reproducción; proyector temporal preparado en RAMA PR79 | No crea anclajes persistentes de vídeo; no asumir seguimiento 3D |
| CAD (DWG/DXF) | No motor CAD validado identificado | Inicialmente derivado PDF/imagen de autor autorizado, conservar original. Conversión futura con licencia/seguridad revisadas |
| IFC/BIM/BCF/IDS | No importador/flujo operativo interoperable demostrado en GO | Futuro adaptador: GUID, unidades, origen, jerarquía, clasificación, cámara y versiones; validación y correspondencia, no promesa actual |

buildingSMART describe IFC como estándar abierto y BCF como intercambio de cuestiones vinculadas a modelos; su manual de entrega atiende origen, niveles, entidades y clasificación. **G:** conservar GUID y versión permitiría evitar remapeos por proximidad cuando se implemente. Validar sintaxis IFC no certifica el edificio ni demuestra exactitud geométrica o normativa. [IFC](https://www.buildingsmart.es/bim/openbim/ifc/), [BCF](https://www.buildingsmart.es/bim/openbim/bcf/), [Manual de entrega](https://www.buildingsmart.es/recursos/manual-de-entrega-de-ifc-edificaci%C3%B3n/).

## 7. Configuración sectorial y GO IA

Reutilizar el catálogo de plantillas sectoriales con publicación/versiones y snapshots, ampliándolo solo donde falten capacidades. Una configuración de sector podrá definir nombres, iconos/colores, tipos de nodo, campos adaptativos, workflows y vínculos a capacidades comunes; no podrá ejecutar scripts arbitrarios, debilitar RLS, inventar roles o habilitar cobros. Las reglas propuestas por IA son borradores, no permisos ni fórmulas comerciales aceptadas.

Cada registro conserva sector/configuración/plantilla y versiones aplicables. Una nueva plantilla genera propuesta de actualización con diff, impacto, permisos y decisión; no sobrescribe la personalización empresarial o las reservas/actas existentes. Formularios solo para lo necesario, acciones abajo, teclado accesible y confirmación visual inmediata.

GO IA central podría resumir documentos, proponer inspecciones, priorizar atrasos y preparar comunicaciones a partir del contenido autorizado. Toda extracción conserva fuente/versión/confianza y permite «no identificado». No certifica cumplimiento técnico ni responsabilidad, cobertura o valoraciones. Datos de un comprador no entrenan por defecto una recomendación para otro. No se han ejecutado inferencias ni envíos a proveedores durante el estudio.
