/** Versioned presentation configuration; it grants no access or execution authority. */
export const SPACE_SECTOR_CONFIG_VERSION = 1;
export const SPACE_SECTORS = [
  {
    id: "promotoras",
    label: "Promotoras",
    icon: "layers",
    color: "#B78A20",
    capabilities: [
      {
        id: "P1",
        label: "Promociones",
        icon: "layers",
        information: "Bloques, unidades, anexos y responsables por fase.",
        actions: "Crear estructura; abrir avance; preparar entrega.",
      },
      {
        id: "P2",
        label: "Obra y avance",
        icon: "activity",
        information: "Frentes, hitos y evidencias de ejecución.",
        actions: "Comparar previsto/observado; solicitar revisión del avance.",
      },
      {
        id: "P3",
        label: "Contratos y empresas",
        icon: "users",
        information: "Partes, alcance, vigencia y facultades acreditadas.",
        actions: "Relacionar empresa; proponer encargo; solicitar aprobación.",
      },
      {
        id: "P4",
        label: "Comercialización",
        icon: "tag",
        information: "Oferta autorizada, unidades y canales participantes.",
        actions: "Preparar ficha; publicar revisión; solicitar retención.",
      },
      {
        id: "P5",
        label: "Personalizaciones",
        icon: "sliders",
        information: "Opciones incluidas, extras y cortes por avance.",
        actions:
          "Explorar acabado; comprobar viabilidad; presentar presupuesto.",
      },
      {
        id: "P6",
        label: "Compradores",
        icon: "user",
        information: "Relación acreditada, unidad y gestiones pendientes.",
        actions:
          "Preparar invitación; pedir documentación; consultar pendientes.",
      },
      {
        id: "P7",
        label: "Inspecciones",
        icon: "check-square",
        information:
          "Checklist, elemento revisado y observaciones verificables.",
        actions:
          "Inspeccionar; registrar defecto; solicitar actuación y comprobación.",
      },
      {
        id: "P8",
        label: "Entregas",
        icon: "package",
        information: "Cita, inventario, llaves y paquete documental.",
        actions: "Revisar paquete; realizar entrega; registrar observaciones.",
      },
      {
        id: "P9",
        label: "Posventa",
        icon: "life-buoy",
        information:
          "Defecto comunicado, antecedentes y garantía referenciada.",
        actions:
          "Comunicar; proponer reparación; comprobar; discrepar o reabrir.",
      },
    ],
  },
  {
    id: "constructoras",
    label: "Constructoras",
    icon: "tool",
    color: "#C66C21",
    capabilities: [
      {
        id: "C1",
        label: "Obras",
        icon: "layers",
        information:
          "Emplazamiento, alcance, promotor y responsables acreditados.",
        actions: "Abrir obra; configurar zonas; consultar encargos.",
      },
      {
        id: "C2",
        label: "Planos y revisiones",
        icon: "activity",
        information: "Documento, revisión, página y finalidad autorizada.",
        actions:
          "Incorporar original; comparar revisiones; solicitar validación.",
      },
      {
        id: "C3",
        label: "Planificación y avance",
        icon: "users",
        information: "Tareas, dependencias declaradas e hitos de obra.",
        actions: "Proponer secuencia; programar; documentar avance comprobado.",
      },
      {
        id: "C4",
        label: "Equipos y subcontratas",
        icon: "tag",
        information: "Empresas canónicas, encargos y responsables temporales.",
        actions:
          "Relacionar participación; solicitar aceptación; coordinar acceso.",
      },
      {
        id: "C5",
        label: "Materiales y suministros",
        icon: "sliders",
        information:
          "Especificación, cantidades verificadas y destino previsto.",
        actions: "Preparar lista; pedir oferta; registrar entrega observada.",
      },
      {
        id: "C6",
        label: "Proveedores",
        icon: "user",
        information:
          "Especialidad, cobertura declarada y antecedentes del encargo.",
        actions: "Buscar autorizado; comparar alcance; preparar solicitud.",
      },
      {
        id: "C7",
        label: "Incidencias y repasos",
        icon: "check-square",
        information: "Defecto localizado, impacto y evidencia original.",
        actions:
          "Registrar; encargar repaso; presentar resultado; solicitar revisión.",
      },
      {
        id: "C8",
        label: "Mediciones y certificaciones",
        icon: "package",
        information: "Partidas, unidades, periodo y cantidades contrastadas.",
        actions:
          "Preparar medición; presentar certificación; solicitar revisión.",
      },
      {
        id: "C9",
        label: "Entregas y recepción",
        icon: "life-buoy",
        information: "Ámbito terminado, reservas y documentos de cierre.",
        actions:
          "Preparar recepción; registrar reservas; acreditar subsanación.",
      },
    ],
  },
  {
    id: "inmobiliarias",
    label: "Inmobiliarias",
    icon: "key",
    color: "#087E86",
    capabilities: [
      {
        id: "I1",
        label: "Inmuebles",
        icon: "layers",
        information:
          "Unidad física, características comprobadas y disponibilidad autorizada.",
        actions: "Abrir ficha; completar pendientes; preparar publicación.",
      },
      {
        id: "I2",
        label: "Propietarios y encargos",
        icon: "activity",
        information: "Titular declarado, mandato y facultades de agencia.",
        actions:
          "Relacionar propietario; revisar encargo; renovar autorización.",
      },
      {
        id: "I3",
        label: "Interesados y compradores",
        icon: "users",
        information: "Necesidad declarada, canal y unidades autorizadas.",
        actions: "Registrar interés; proponer visita; preparar seguimiento.",
      },
      {
        id: "I4",
        label: "Visitas",
        icon: "tag",
        information: "Asistentes autorizados, inmueble y acceso necesario.",
        actions: "Proponer horario; confirmar cita; registrar resultado.",
      },
      {
        id: "I5",
        label: "Recorridos y planos",
        icon: "sliders",
        information: "Representaciones, versión y zonas documentadas.",
        actions: "Abrir recorrido; anotar duda; solicitar comprobación.",
      },
      {
        id: "I6",
        label: "Reservas comerciales",
        icon: "user",
        information: "Unidad única, condiciones y solicitante autorizado.",
        actions:
          "Preparar solicitud; pedir retención; confirmar/liberar con autoridad.",
      },
      {
        id: "I7",
        label: "Valoraciones",
        icon: "check-square",
        information:
          "Finalidad, comparables autorizados y supuestos de cálculo.",
        actions:
          "Preparar estimación; revisar evidencia; pedir valoración profesional.",
      },
      {
        id: "I8",
        label: "Documentación",
        icon: "package",
        information:
          "Faltantes, clasificación, vigencia y destinatarios permitidos.",
        actions:
          "Solicitar documento; revisar versión; preparar paquete autorizado.",
      },
      {
        id: "I9",
        label: "Operaciones",
        icon: "life-buoy",
        information: "Compraventa/alquiler, hitos y partes acreditadas.",
        actions:
          "Coordinar pendientes; preparar cita; registrar hitos probados.",
      },
    ],
  },
  {
    id: "aseguradoras",
    label: "Aseguradoras",
    icon: "shield",
    color: "#2374B4",
    capabilities: [
      {
        id: "S1",
        label: "Riesgos e inmuebles",
        icon: "layers",
        information: "Bien asegurado, uso declarado y evidencias disponibles.",
        actions:
          "Relacionar inmueble; revisar descripción; pedir datos faltantes.",
      },
      {
        id: "S2",
        label: "Pólizas",
        icon: "activity",
        information:
          "Coberturas documentadas, capitales, exclusiones y vigencia.",
        actions:
          "Incorporar revisión; consultar cláusula; solicitar aclaración.",
      },
      {
        id: "S3",
        label: "Siniestros",
        icon: "users",
        information: "Hecho comunicado, fechas, daños y expediente asignado.",
        actions:
          "Preparar comunicación; aportar información; consultar tramitación.",
      },
      {
        id: "S4",
        label: "Peritaciones",
        icon: "tag",
        information:
          "Objeto del encargo, hipótesis y comprobaciones pendientes.",
        actions:
          "Programar inspección; documentar valoración; presentar informe.",
      },
      {
        id: "S5",
        label: "Daños y evidencias",
        icon: "sliders",
        information: "Daño observado, posición, fecha y procedencia.",
        actions: "Capturar original; relacionar vista; señalar incertidumbre.",
      },
      {
        id: "S6",
        label: "Reparaciones",
        icon: "user",
        information:
          "Alcance autorizado, acceso, materiales y resultado propuesto.",
        actions:
          "Preparar encargo; acordar cita; presentar reparación; comprobar.",
      },
      {
        id: "S7",
        label: "Profesionales",
        icon: "check-square",
        information: "Identidad, oficio y alcance del encargo.",
        actions:
          "Seleccionar candidato; solicitar disponibilidad; preparar participación.",
      },
      {
        id: "S8",
        label: "Resoluciones e indemnizaciones",
        icon: "package",
        information: "Decisión, fundamento, importe y facultades del decisor.",
        actions:
          "Preparar propuesta; solicitar decisión; incorporar comprobante real.",
      },
      {
        id: "S9",
        label: "Seguimiento y expediente",
        icon: "life-buoy",
        information: "Cronología, responsables, comunicaciones y pendientes.",
        actions:
          "Consultar historial; preparar recordatorio; solicitar revisión motivada.",
      },
    ],
  },
  {
    id: "hoteles",
    label: "Hoteles y alojamientos",
    icon: "moon",
    color: "#8252AB",
    capabilities: [
      {
        id: "H1",
        label: "Habitaciones",
        icon: "layers",
        information:
          "Tipología, equipamiento y disponibilidad técnica declarada.",
        actions:
          "Abrir estancia; registrar revisión; proponer retirada del servicio.",
      },
      {
        id: "H2",
        label: "Zonas comunes",
        icon: "activity",
        information:
          "Accesos, usos y elementos compartidos del establecimiento.",
        actions: "Inspeccionar zona; señalar defecto; coordinar intervención.",
      },
      {
        id: "H3",
        label: "Instalaciones y equipos",
        icon: "users",
        information: "Sistema, serie, ubicación y zonas servidas.",
        actions:
          "Identificar equipo; consultar manual; solicitar revisión técnica.",
      },
      {
        id: "H4",
        label: "Limpieza y pisos",
        icon: "tag",
        information: "Habitaciones/zonas asignadas y tareas del turno.",
        actions: "Aceptar tarea; registrar autocontrol; solicitar supervisión.",
      },
      {
        id: "H5",
        label: "Mantenimiento",
        icon: "sliders",
        information: "Planes aprobados, periodicidad y recursos necesarios.",
        actions: "Programar revisión; preparar encargo; registrar resultado.",
      },
      {
        id: "H6",
        label: "Incidencias",
        icon: "user",
        information: "Avería, habitación/zona y afectación declarada.",
        actions: "Comunicar; proponer atención; coordinar acceso; comprobar.",
      },
      {
        id: "H7",
        label: "Proveedores",
        icon: "check-square",
        information:
          "Especialidad, contrato y condiciones del establecimiento.",
        actions: "Preparar solicitud; comparar alcance; coordinar visita.",
      },
      {
        id: "H8",
        label: "Inspecciones y cumplimiento",
        icon: "package",
        information: "Requisitos identificados, fuente y evidencia exigida.",
        actions:
          "Preparar checklist; inspeccionar; solicitar dictamen competente.",
      },
      {
        id: "H9",
        label: "Reformas",
        icon: "life-buoy",
        information: "Alcance, fases y afección al funcionamiento.",
        actions:
          "Comparar alternativas; solicitar aprobación; coordinar cierre de zona.",
      },
    ],
  },
  {
    id: "comunidades",
    label: "Comunidades de propietarios",
    icon: "users",
    color: "#387A52",
    capabilities: [
      {
        id: "F1",
        label: "Edificios",
        icon: "layers",
        information: "Identificación, régimen y responsables vigentes.",
        actions:
          "Configurar estructura; relacionar gestor; consultar historial.",
      },
      {
        id: "F2",
        label: "Zonas y elementos comunes",
        icon: "activity",
        information:
          "Ubicación, uso y naturaleza común/privativa pendiente o acreditada.",
        actions:
          "Identificar elemento; relacionar instalación; pedir aclaración.",
      },
      {
        id: "F3",
        label: "Propietarios y representación",
        icon: "users",
        information:
          "Relaciones temporales, domicilios autorizados y facultades acreditadas.",
        actions: "Proponer invitación; acreditar mandato; revocar acceso.",
      },
      {
        id: "F4",
        label: "Mantenimiento",
        icon: "tag",
        information: "Servicios, periodicidades aprobadas y responsables.",
        actions: "Preparar plan; solicitar visita; revisar resultado.",
      },
      {
        id: "F5",
        label: "Averías",
        icon: "sliders",
        information: "Daño, afectación y urgencia a valorar.",
        actions:
          "Comunicar; activar protocolo autorizado; coordinar y comprobar.",
      },
      {
        id: "F6",
        label: "Proveedores",
        icon: "user",
        information: "Especialidad, contrato y obras/servicios asignados.",
        actions: "Preparar petición; revisar ofertas; proponer selección.",
      },
      {
        id: "F7",
        label: "Presupuestos y acuerdos",
        icon: "check-square",
        information: "Ofertas comparables, competencia y decisión documentada.",
        actions:
          "Preparar comparación; solicitar decisión; incorporar acuerdo acreditado.",
      },
      {
        id: "F8",
        label: "Obras",
        icon: "package",
        information: "Actuación, financiación prevista y afectación a vecinos.",
        actions:
          "Preparar alcance; coordinar ejecución; registrar recepción y reservas.",
      },
      {
        id: "F9",
        label: "Inspecciones y documentos",
        icon: "life-buoy",
        information:
          "Inspecciones, requisitos y versiones disponibles del edificio.",
        actions:
          "Preparar visita; revisar faltantes; compartir paquete autorizado.",
      },
    ],
  },
  {
    id: "empresas",
    label: "Empresas",
    icon: "briefcase",
    color: "#515DA5",
    capabilities: [
      {
        id: "E1",
        label: "Centros",
        icon: "layers",
        information: "Sedes, uso y responsables por ubicación.",
        actions: "Configurar centro; relacionar equipos; abrir pendientes.",
      },
      {
        id: "E2",
        label: "Instalaciones",
        icon: "activity",
        information: "Sistemas, ubicación y zonas servidas.",
        actions:
          "Relacionar instalación; consultar manual; solicitar revisión.",
      },
      {
        id: "E3",
        label: "Equipamiento",
        icon: "users",
        information: "Activos, serie, emplazamiento y garantía documentada.",
        actions:
          "Inventariar; registrar traslado; preparar reparación o reposición.",
      },
      {
        id: "E4",
        label: "Mantenimiento",
        icon: "tag",
        information: "Planes aprobados, tareas y recursos.",
        actions: "Programar; preparar encargo; presentar y revisar resultado.",
      },
      {
        id: "E5",
        label: "Seguridad y prevención",
        icon: "sliders",
        information: "Riesgo observado, protocolo y medidas autorizadas.",
        actions:
          "Comunicar riesgo; solicitar evaluación; seguir medida acordada.",
      },
      {
        id: "E6",
        label: "Incidencias",
        icon: "user",
        information: "Fallo, impacto y ubicación comprobada.",
        actions:
          "Registrar; coordinar intervención; presentar resultado; solicitar comprobación.",
      },
      {
        id: "E7",
        label: "Proveedores",
        icon: "check-square",
        information: "Especialidad, cobertura y contrato vigente.",
        actions: "Preparar solicitud; revisar alcance; coordinar acceso.",
      },
      {
        id: "E8",
        label: "Inspecciones",
        icon: "package",
        information: "Requisito identificado, inspector y evidencia exigida.",
        actions:
          "Preparar checklist; inspeccionar; solicitar corrección y dictamen.",
      },
      {
        id: "E9",
        label: "Reformas y cambios",
        icon: "life-buoy",
        information: "Distribución observada, propuesta y afección al uso.",
        actions:
          "Comparar alternativas; pedir aprobación; coordinar intervención.",
      },
    ],
  },
  {
    id: "particulares",
    label: "Particulares",
    icon: "home",
    color: "#BD5D59",
    capabilities: [
      {
        id: "U1",
        label: "Mis viviendas",
        icon: "layers",
        information: "Espacios propios o de uso acreditado.",
        actions:
          "Crear vivienda; abrir expediente; preparar acceso delimitado.",
      },
      {
        id: "U2",
        label: "Estancias",
        icon: "activity",
        information: "Habitaciones, elementos y representaciones disponibles.",
        actions: "Abrir estancia; localizar elemento; señalar dato pendiente.",
      },
      {
        id: "U3",
        label: "Mis bienes",
        icon: "users",
        information: "Equipo, serie, ubicación y garantía aportada.",
        actions:
          "Registrar bien; trasladar; consultar manual; preparar reparación.",
      },
      {
        id: "U4",
        label: "Averías",
        icon: "tag",
        information: "Problema observado, afectación y evidencia disponible.",
        actions: "Comunicar; proponer atención; coordinar acceso; comprobar.",
      },
      {
        id: "U5",
        label: "Reparaciones",
        icon: "sliders",
        information: "Alcance acordado, profesional y presupuesto revisado.",
        actions:
          "Pedir oferta; aceptar encargo; presentar resultado; discrepar.",
      },
      {
        id: "U6",
        label: "Reformas",
        icon: "user",
        information: "Necesidad, alternativas y restricciones documentadas.",
        actions:
          "Preparar idea; consultar técnico; aprobar alcance; seguir ejecución.",
      },
      {
        id: "U7",
        label: "Profesionales",
        icon: "check-square",
        information: "Oficio, cobertura declarada y oferta pertinente.",
        actions:
          "Buscar candidato; solicitar disponibilidad; preparar encargo.",
      },
      {
        id: "U8",
        label: "Compras",
        icon: "package",
        information: "Necesidad, medidas compatibles y ofertas fechadas.",
        actions:
          "Preparar lista; comparar alcance; registrar adquisición acreditada.",
      },
      {
        id: "U9",
        label: "Documentos y garantías",
        icon: "life-buoy",
        information: "Versiones, procedencia y fechas documentadas.",
        actions:
          "Incorporar; buscar; preparar reclamación; compartir selección.",
      },
    ],
  },
  {
    id: "otros",
    label: "Otros sectores",
    icon: "grid",
    color: "#566778",
    capabilities: [
      {
        id: "O1",
        label: "Espacios",
        icon: "layers",
        information: "Nodos y usos definidos por plantilla publicada.",
        actions: "Configurar estructura; abrir espacio; revisar clasificación.",
      },
      {
        id: "O2",
        label: "Activos",
        icon: "activity",
        information: "Equipos y atributos necesarios para el sector.",
        actions:
          "Identificar; localizar; relacionar mantenimiento o reposición.",
      },
      {
        id: "O3",
        label: "Actuaciones",
        icon: "users",
        information: "Objetivo, responsable y resultado esperado.",
        actions:
          "Proponer; solicitar aceptación; coordinar; presentar; revisar.",
      },
      {
        id: "O4",
        label: "Equipo",
        icon: "tag",
        information: "Participantes, funciones y facultades acreditadas.",
        actions:
          "Proponer invitación; acreditar función; revisar o revocar acceso.",
      },
      {
        id: "O5",
        label: "Proveedores",
        icon: "sliders",
        information: "Especialidades y condiciones relevantes del sector.",
        actions: "Buscar; pedir oferta; revisar alcance; preparar encargo.",
      },
      {
        id: "O6",
        label: "Documentos",
        icon: "user",
        information: "Tipos, versiones y destinatarios según finalidad.",
        actions:
          "Incorporar; revisar; preparar paquete; retirar recuperablemente.",
      },
      {
        id: "O7",
        label: "Inspecciones",
        icon: "check-square",
        information: "Checklist publicado, inspector y resultado verificable.",
        actions: "Iniciar; observar; pedir corrección; presentar dictamen.",
      },
      {
        id: "O8",
        label: "Calendario y avisos",
        icon: "package",
        information: "Citas, actuaciones y vencimientos con fuente.",
        actions:
          "Proponer cita; confirmar cuando proceda; configurar recordatorio.",
      },
      {
        id: "O9",
        label: "Gestión del sector",
        icon: "life-buoy",
        information: "Nombres, campos, roles propuestos y reglas publicadas.",
        actions:
          "Preparar configuración; revisar impacto; publicar versión autorizada.",
      },
    ],
  },
] as const;
export type SpaceSectorId = (typeof SPACE_SECTORS)[number]["id"];
export type SectorCapability =
  (typeof SPACE_SECTORS)[number]["capabilities"][number];
export function spaceSector(id: string) {
  return SPACE_SECTORS.find((s) => s.id === id);
}
