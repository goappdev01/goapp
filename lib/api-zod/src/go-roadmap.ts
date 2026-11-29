/** Canonical roadmap, extracted without changing the approved names/hierarchy.
 * Progress describes historical planning only; board generation never imports it as task state. */
export type GoRoadmapNode = {key:string;emoji:string;label:string;color:string;progress:number;desc:string;children?:GoRoadmapNode[]};
export const GO_ROADMAP_TREE: GoRoadmapNode[] = [
  /* ══════════════════════════════════════════════════════
     1. GO HUMANITY
  ══════════════════════════════════════════════════════ */
  {
    key: "humanity", emoji: "🟢", label: "GO HUMANITY", color: "#3D9A84", progress: 9,
    desc: "Calidad de vida, cooperación ciudadana y cohesión social.",
    children: [
      {
        key: "vulnerabilidad", emoji: "❤️", label: "Vulnerabilidad", color: "#e11d48", progress: 0,
        desc: "Ayuda a personas en situaciones difíciles y coordinación de recursos.",
        children: [
          {
            key: "observatory", emoji: "👁️", label: "GO Observatory", color: "#1d4ed8", progress: 0,
            desc: "Observatorio mundial de necesidades, riesgos y oportunidades. Detecta dónde hace falta actuar sin intervenir directamente.",
            children: [
              { key: "obs_sinHogar",   emoji: "🏚️", label: "Personas sin hogar",          color: "#1d4ed8", progress: 0, desc: "Detección de personas sin hogar en tiempo real." },
              { key: "obs_hambre",     emoji: "🍽️", label: "Hambre",                       color: "#1d4ed8", progress: 0, desc: "Zonas con inseguridad alimentaria detectada." },
              { key: "obs_conflictos", emoji: "⚠️", label: "Lugares conflictivos",         color: "#1d4ed8", progress: 0, desc: "Mapeo de zonas de riesgo y conflicto." },
              { key: "obs_mayores",    emoji: "👴", label: "Personas mayores solas",        color: "#1d4ed8", progress: 0, desc: "Indicadores de aislamiento en personas mayores." },
              { key: "obs_urgentes",   emoji: "🆘", label: "Necesidades urgentes",          color: "#1d4ed8", progress: 0, desc: "Canal de necesidades críticas detectadas." },
              { key: "obs_recursos",   emoji: "🔗", label: "Recursos disponibles",          color: "#1d4ed8", progress: 0, desc: "Mapa de recursos sociales disponibles." },
              { key: "obs_excedentes", emoji: "📦", label: "Excedentes",                   color: "#1d4ed8", progress: 0, desc: "Excedentes materiales y alimentarios localizados." },
              { key: "obs_donaciones", emoji: "🎁", label: "Donaciones disponibles",        color: "#1d4ed8", progress: 0, desc: "Donaciones activas pendientes de asignación." },
              { key: "obs_alertas",    emoji: "🔔", label: "Alertas ciudadanas",            color: "#1d4ed8", progress: 0, desc: "Alertas reportadas por la comunidad." },
              { key: "obs_oport",      emoji: "💡", label: "Oportunidades sociales",        color: "#1d4ed8", progress: 0, desc: "Oportunidades de intervención social detectadas." },
              { key: "obs_catastrofes",emoji: "🌪️", label: "Catástrofes",                  color: "#1d4ed8", progress: 0, desc: "Seguimiento de emergencias y catástrofes." },
              { key: "obs_salud",      emoji: "🏥", label: "Salud",                         color: "#1d4ed8", progress: 0, desc: "Indicadores de salud pública por zona." },
              { key: "obs_transporte", emoji: "🚌", label: "Transporte",                    color: "#1d4ed8", progress: 0, desc: "Carencias de movilidad y transporte." },
              { key: "obs_desempleo",  emoji: "📉", label: "Desempleo",                     color: "#1d4ed8", progress: 0, desc: "Tasas y focos de desempleo detectados." },
              { key: "obs_eticos",     emoji: "⚖️", label: "Indicadores éticos",            color: "#1d4ed8", progress: 0, desc: "Métricas de equidad y justicia social." },
              { key: "obs_medioamb",   emoji: "🌿", label: "Indicadores medioambientales",  color: "#1d4ed8", progress: 0, desc: "Impacto ambiental y sostenibilidad." },
              { key: "obs_ia",         emoji: "🤖", label: "IA predictiva",                 color: "#1d4ed8", progress: 0, desc: "Modelos predictivos de necesidades futuras." },
              { key: "obs_mapa",       emoji: "🌍", label: "Mapa mundial",                  color: "#1d4ed8", progress: 0, desc: "Vista global unificada del observatorio." },
            ],
          },
          { key: "sinHogar",     emoji: "🏚️", label: "Personas sin hogar",          color: "#e11d48", progress: 0, desc: "Localización y apoyo a personas sin hogar." },
          { key: "hambre",       emoji: "🍽️", label: "Hambre",                        color: "#e11d48", progress: 0, desc: "Zonas con inseguridad alimentaria y distribución de alimentos." },
          { key: "conflictos",   emoji: "⚠️", label: "Lugares conflictivos",          color: "#e11d48", progress: 0, desc: "Mapa colaborativo de zonas de riesgo y conflicto." },
          { key: "mayoresSolos", emoji: "👴", label: "Personas mayores solas",         color: "#e11d48", progress: 0, desc: "Apoyo y acompañamiento a mayores en situación de soledad." },
          { key: "necesidades",  emoji: "🆘", label: "Necesidades urgentes",           color: "#e11d48", progress: 0, desc: "Canal de necesidades críticas e inmediatas." },
          { key: "recursos",     emoji: "🔗", label: "Recursos disponibles",           color: "#e11d48", progress: 0, desc: "Mapa de recursos sociales disponibles para asignación." },
          { key: "excedentes",   emoji: "📦", label: "Excedentes",                    color: "#e11d48", progress: 0, desc: "Excedentes materiales y alimentarios listos para redistribuir." },
          { key: "donaciones",   emoji: "🎁", label: "Donaciones disponibles",         color: "#e11d48", progress: 0, desc: "Gestión de donaciones económicas y en especie." },
          { key: "alertas",      emoji: "🔔", label: "Alertas ciudadanas",             color: "#e11d48", progress: 0, desc: "Sistema de alertas reportadas por la comunidad." },
          { key: "oportunidades",emoji: "💡", label: "Oportunidades sociales",         color: "#e11d48", progress: 0, desc: "Oportunidades de intervención social detectadas por Observatory." },
          { key: "salud",        emoji: "🏥", label: "Salud",                          color: "#e11d48", progress: 0, desc: "Indicadores de salud pública y acceso a atención médica." },
          { key: "transporte",   emoji: "🚌", label: "Transporte",                     color: "#e11d48", progress: 0, desc: "Carencias de movilidad y acceso al transporte." },
          { key: "desempleo",    emoji: "📉", label: "Desempleo",                      color: "#e11d48", progress: 0, desc: "Tasas y focos de desempleo para intervención." },
          { key: "catastrofes",  emoji: "🌪️", label: "Catástrofes",                  color: "#e11d48", progress: 0, desc: "Emergencias, catástrofes naturales y respuesta humanitaria." },
          { key: "eticos",       emoji: "⚖️", label: "Indicadores éticos",            color: "#e11d48", progress: 0, desc: "Métricas de equidad, justicia social y bienestar." },
          { key: "medioamb",     emoji: "🌿", label: "Indicadores medioambientales",   color: "#e11d48", progress: 0, desc: "Impacto ambiental, contaminación y sostenibilidad." },
          { key: "iaPredict",    emoji: "🤖", label: "IA predictiva",                  color: "#e11d48", progress: 0, desc: "Modelos predictivos de necesidades futuras alimentados por Observatory." },
          { key: "mapaMundial",  emoji: "🌍", label: "Mapa mundial",                   color: "#e11d48", progress: 0, desc: "Vista global unificada — la pieza central de GO Observatory." },
        ],
      },
      {
        key: "etica", emoji: "👽", label: "Ética ❤️👽55👽❤️", color: "#6366f1", progress: 0,
        desc: "Reglas, principios y valores del ecosistema GO.",
        children: [
          { key: "pilaresEticos", emoji: "🏛️", label: "Pilares fundamentales de ética", color: "#6366f1", progress: 0, desc: "Base inicial pendiente de validación multidisciplinar." },
          { key: "principiosGO",   emoji: "📜", label: "Principios GO",                  color: "#6366f1", progress: 0, desc: "Fundamentos éticos que rigen todo GO." },
          { key: "protVuln",       emoji: "🛡️", label: "Protección personas vulnerables", color: "#6366f1", progress: 0, desc: "Protocolo especial para colectivos sensibles." },
          { key: "transparencia",  emoji: "🔍", label: "Transparencia",                   color: "#6366f1", progress: 0, desc: "Claridad en algoritmos, datos y decisiones." },
          { key: "usoIA",          emoji: "🤖", label: "Uso responsable IA",              color: "#6366f1", progress: 0, desc: "Límites y criterios éticos para la IA GO." },
          { key: "derechos",       emoji: "⚖️", label: "Derechos y deberes",              color: "#6366f1", progress: 0, desc: "Marco de derechos y obligaciones de usuarios." },
          { key: "bienestar",      emoji: "💚", label: "Bienestar colectivo",             color: "#6366f1", progress: 0, desc: "Impacto positivo en el tejido social." },
          { key: "seguridad",      emoji: "🔒", label: "Seguridad",                       color: "#6366f1", progress: 0, desc: "Protección de datos, privacidad y acceso." },
          { key: "indicadores",    emoji: "📊", label: "Indicadores éticos",              color: "#6366f1", progress: 0, desc: "KPIs de ética y seguimiento continuo." },
          { key: "preguntasEticas",emoji: "❓", label: "Preguntas éticas por módulo",     color: "#6366f1", progress: 0, desc: "Checklist ético para cada funcionalidad." },
          { key: "consecuencias",  emoji: "🔗", label: "Consecuencias de acciones",       color: "#6366f1", progress: 0, desc: "Trazabilidad de impactos de cada decisión." },
        ],
      },
      { key: "vecinos",     emoji: "🏘️", label: "Vecinos",               color: "#3D9A84", progress: 20, desc: "Red de vecinos y comunidad local." },
      { key: "alertas",     emoji: "🔔", label: "Alertas ciudadanas",    color: "#3D9A84", progress: 10, desc: "Sistema de alertas de seguridad ciudadana." },
      { key: "conflictos",  emoji: "⚠️", label: "Lugares conflictivos",  color: "#3D9A84", progress: 0,  desc: "Mapa colaborativo de zonas de riesgo." },
      { key: "mayores",     emoji: "👴", label: "Ayuda personas mayores", color: "#3D9A84", progress: 0,  desc: "Apoyo y acompañamiento a mayores." },
      { key: "children",    emoji: "🚸", label: "Uber Children",          color: "#3D9A84", progress: 0,  desc: "Transporte seguro de menores." },
      { key: "ayudaVec",   emoji: "🤲", label: "Ayuda vecinal",          color: "#3D9A84", progress: 5,  desc: "Apoyo entre vecinos del mismo barrio." },
      { key: "objetosPerd", emoji: "🔑", label: "Objetos perdidos",       color: "#3D9A84", progress: 0,  desc: "Sistema de objetos perdidos y encontrados." },
      { key: "transpComp",  emoji: "🚌", label: "Transporte compartido",  color: "#3D9A84", progress: 0,  desc: "Compartir trayectos con vecinos." },
      { key: "compartirH",  emoji: "🔄", label: "Compartir",              color: "#3D9A84", progress: 15, desc: "Motor transversal — compartir recursos." },
      { key: "tengoQuieroH",emoji: "🔁", label: "Tengo / Quiero",         color: "#3D9A84", progress: 15, desc: "Motor transversal — intercambio de necesidades." },
    ],
  },

  /* ══════════════════════════════════════════════════════
     2. GO SOCIAL
  ══════════════════════════════════════════════════════ */
  {
    key: "social", emoji: "🟠", label: "GO SOCIAL", color: "#f97316", progress: 43,
    desc: "Actividades cotidianas y marketplace social.",
    children: [
      { key: "comida",      emoji: "🍔", label: "Comida",          color: "#f97316", progress: 80,  desc: "Pedir comida a domicilio." },
      { key: "cafe",        emoji: "☕", label: "Café",             color: "#f97316", progress: 70,  desc: "Reservar cafeterías y bares." },
      { key: "viajes",      emoji: "✈️", label: "Viajes",           color: "#f97316", progress: 20,  desc: "Planificación y reserva de viajes." },
      { key: "fiesta",      emoji: "🎉", label: "Fiesta",           color: "#f97316", progress: 10,  desc: "Organización de eventos y fiestas." },
      { key: "deportes",    emoji: "⚽", label: "Deportes",         color: "#f97316", progress: 30,  desc: "Instalaciones y actividades deportivas." },
      { key: "marketplace", emoji: "🛍️", label: "Marketplace",      color: "#f97316", progress: 60,  desc: "Compraventa entre particulares." },
      { key: "actividades", emoji: "🎭", label: "Actividades",      color: "#f97316", progress: 10,  desc: "Ocio y actividades culturales." },
      { key: "eventos",     emoji: "📅", label: "Eventos",          color: "#f97316", progress: 5,   desc: "Descubrir y asistir a eventos." },
      { key: "compras",     emoji: "🛒", label: "Compras",          color: "#f97316", progress: 20,  desc: "Compras en tiendas locales." },
      { key: "otro",        emoji: "➕", label: "Otro",             color: "#f97316", progress: 100, desc: "Categoría abierta." },
      { key: "compartirS",  emoji: "🔄", label: "Compartir",        color: "#f97316", progress: 15,  desc: "Motor transversal — compartir recursos." },
      { key: "tengoQuieroS",emoji: "🔁", label: "Tengo / Quiero",   color: "#f97316", progress: 15,  desc: "Motor transversal — intercambio de necesidades." },
    ],
  },

  /* ══════════════════════════════════════════════════════
     3. GO COMUNICACIÓN
  ══════════════════════════════════════════════════════ */
  {
    key: "comunicacion", emoji: "🔵", label: "GO COMUNICACIÓN", color: "#4A80BD", progress: 39,
    desc: "Relación entre personas, empresas y grupos.",
    children: [
      { key: "chat",       emoji: "💬", label: "Chat",                 color: "#4A80BD", progress: 90, desc: "Mensajería directa e instantánea." },
      { key: "contactos",  emoji: "📒", label: "Contactos",            color: "#4A80BD", progress: 85, desc: "Libreta de contactos integrada." },
      { key: "notas",      emoji: "📝", label: "Notas",                color: "#4A80BD", progress: 70, desc: "Notas personales y compartidas." },
      { key: "reuniones",  emoji: "🎙️", label: "Reuniones",            color: "#4A80BD", progress: 40, desc: "Videollamadas y reuniones virtuales." },
      { key: "traduccion", emoji: "🌍", label: "Traducción automática", color: "#4A80BD", progress: 10, desc: "Traducción en tiempo real de mensajes." },
      { key: "grupos",     emoji: "👥", label: "Grupos",                color: "#4A80BD", progress: 25, desc: "Grupos de conversación y equipos." },
      { key: "multinivel", emoji: "🌐", label: "Multinivel",            color: "#4A80BD", progress: 5,  desc: "Comunicación multi-nivel jerárquico." },
      { key: "enviosMas",  emoji: "📢", label: "Envíos masivos",        color: "#4A80BD", progress: 5,  desc: "Notificaciones y mensajes masivos." },
      { key: "iaConv",     emoji: "🤖", label: "IA conversacional",     color: "#4A80BD", progress: 20, desc: "Asistente IA integrado en el chat." },
    ],
  },

  /* ══════════════════════════════════════════════════════
     4. GO EMPRESA
  ══════════════════════════════════════════════════════ */
  {
    key: "empresa", emoji: "🟣", label: "GO EMPRESA", color: "#7C69BE", progress: 20,
    desc: "Ecosistema superior de actividad empresarial.",
    children: [
      {
        key: "servicios", emoji: "🔧", label: "GO Servicios", color: "#9b59b6", progress: 15,
        desc: "Servicios para particulares y empresas.",
        children: [
          { key: "peluquerias",  emoji: "✂️", label: "Peluquerías",             color: "#9b59b6", progress: 40, desc: "Reservas en peluquerías y barberías." },
          { key: "restaurantes", emoji: "🍽️", label: "Restaurantes",            color: "#9b59b6", progress: 40, desc: "Reservas en restaurantes." },
          { key: "hoteles",      emoji: "🏨", label: "Hoteles",                 color: "#9b59b6", progress: 0,  desc: "Reservas y gestión hotelera." },
          { key: "clinicas",     emoji: "🏥", label: "Clínicas",                color: "#9b59b6", progress: 0,  desc: "Citas médicas y clínicas." },
          { key: "gimnasios",    emoji: "🏋️", label: "Gimnasios",               color: "#9b59b6", progress: 0,  desc: "Reservas de instalaciones deportivas." },
          { key: "autonomos",    emoji: "👤", label: "Profesionales autónomos", color: "#9b59b6", progress: 0,  desc: "Directorio de profesionales independientes." },
          { key: "domicilio",    emoji: "🏠", label: "Servicios a domicilio",   color: "#9b59b6", progress: 0,  desc: "Servicios que van al cliente." },
          { key: "svcEmpresas",  emoji: "🏢", label: "Servicios para empresas", color: "#9b59b6", progress: 0,  desc: "B2B de servicios profesionales." },
          { key: "reservasSvc",  emoji: "📆", label: "Reservas de servicios",   color: "#9b59b6", progress: 70, desc: "Motor de reservas integrado." },
          {
            key: "prl", emoji: "🦺", label: "GO PRL", color: "#C25A5A", progress: 70,
            desc: "Prevención de riesgos laborales.",
            children: [
              { key: "extintores",   emoji: "🧯", label: "Extintores",              color: "#C25A5A", progress: 35, desc: "Control y revisión de extintores." },
              { key: "epi",          emoji: "🥽", label: "EPI",                     color: "#C25A5A", progress: 10, desc: "Gestión de equipos de protección individual." },
              { key: "auditorias",   emoji: "📋", label: "Auditorías",              color: "#C25A5A", progress: 5,  desc: "Auditorías de seguridad periódicas." },
              { key: "senializacion",emoji: "⚠️", label: "Señalización",            color: "#C25A5A", progress: 0,  desc: "Señalización de riesgos y seguridad." },
              { key: "salidas",      emoji: "🚪", label: "Salidas de emergencia",   color: "#C25A5A", progress: 0,  desc: "Control de vías de evacuación." },
              { key: "planesEvac",   emoji: "🗺️", label: "Planes de evacuación",    color: "#C25A5A", progress: 0,  desc: "Planes y simulacros de evacuación." },
              { key: "formacion",    emoji: "📚", label: "Formación",               color: "#C25A5A", progress: 5,  desc: "Formación en PRL para empleados." },
              { key: "revisiones",   emoji: "🔍", label: "Revisiones",              color: "#C25A5A", progress: 0,  desc: "Revisiones periódicas reglamentarias." },
              { key: "docPRL",       emoji: "📄", label: "Documentación PRL",       color: "#C25A5A", progress: 0,  desc: "Gestión documental de PRL." },
              { key: "clientesPRL",  emoji: "🏢", label: "Empresas cliente PRL",    color: "#C25A5A", progress: 0,  desc: "Cartera de clientes del servicio PRL." },
            ],
          },
        ],
      },
      {
        key: "industry", emoji: "🏭", label: "GO Industry", color: "#C4883A", progress: 8,
        desc: "Procesos industriales y producción.",
        children: [
          { key: "produccion",   emoji: "⚙️", label: "Producción",          color: "#C4883A", progress: 15, desc: "Control de producción y líneas." },
          { key: "mantenimiento",emoji: "🔧", label: "Mantenimiento",        color: "#C4883A", progress: 20, desc: "Gestión de mantenimiento industrial." },
          { key: "logInterna",   emoji: "📦", label: "Logística interna",    color: "#C4883A", progress: 15, desc: "Movimiento interno de materiales." },
          { key: "sensores",     emoji: "📡", label: "Sensores",             color: "#C4883A", progress: 5,  desc: "Red de sensores industriales." },
          { key: "alarmas",      emoji: "🔔", label: "Alarmas",              color: "#C4883A", progress: 5,  desc: "Sistema de alarmas de planta." },
          { key: "kpis",         emoji: "📊", label: "KPIs",                 color: "#C4883A", progress: 10, desc: "Indicadores clave de producción." },
          { key: "planos",       emoji: "📐", label: "Planos industriales",  color: "#C4883A", progress: 5,  desc: "Planos y esquemas de instalaciones." },
          { key: "averias",      emoji: "⚡", label: "Averías predictivas",  color: "#C4883A", progress: 100,  desc: "Mantenimiento predictivo por IA." },
          { key: "materias",     emoji: "🧱", label: "Materias primas",      color: "#C4883A", progress: 0,  desc: "Control de stock de materias primas." },
          { key: "capacidad",    emoji: "📈", label: "Capacidad productiva", color: "#C4883A", progress: 0,  desc: "Análisis de capacidad de producción." },
          { key: "compartirI",   emoji: "🔄", label: "Compartir",            color: "#C4883A", progress: 0,  desc: "Motor transversal — compartir recursos." },
          { key: "tengoQuieroI", emoji: "🔁", label: "Tengo / Quiero",       color: "#C4883A", progress: 0,  desc: "Motor transversal — intercambio." },
        ],
      },
      { key: "reservasEmp",  emoji: "📆", label: "Reservas empresa",   color: "#7C69BE", progress: 70, desc: "Motor de reservas para negocios." },
      { key: "rutasEmp",     emoji: "🗺️", label: "Rutas empresa",       color: "#7C69BE", progress: 60, desc: "Gestión de rutas y repartos." },
      { key: "crm",          emoji: "🤝", label: "CRM",                  color: "#7C69BE", progress: 10, desc: "Gestión de clientes y relaciones." },
      { key: "docEmp",       emoji: "📄", label: "Documentación",        color: "#7C69BE", progress: 10, desc: "Gestión documental empresarial." },
      { key: "b2b",          emoji: "🏢", label: "Marketplace B2B",      color: "#7C69BE", progress: 0,  desc: "Compraventa entre empresas." },
      { key: "comprasEmp",   emoji: "🛒", label: "Compras empresa",      color: "#7C69BE", progress: 0,  desc: "Gestión de compras corporativas." },
      { key: "compartirE",   emoji: "🔄", label: "Compartir",            color: "#7C69BE", progress: 0,  desc: "Motor transversal — compartir recursos entre empresas del ecosistema." },
      { key: "tengoQuieroE", emoji: "🔁", label: "Tengo / Quiero",       color: "#7C69BE", progress: 0,  desc: "Motor transversal — intercambio." },
    ],
  },

  /* ══════════════════════════════════════════════════════
     5. GO LOGÍSTICA
  ══════════════════════════════════════════════════════ */
  {
    key: "logistica", emoji: "🚛", label: "GO LOGÍSTICA", color: "#0ea5e9", progress: 10,
    desc: "Mueve personas, productos, materias primas y servicios entre todos los módulos.",
    children: [
      { key: "transpPersonas",  emoji: "🚶", label: "Transporte personas",    color: "#0ea5e9", progress: 0,  desc: "Movilidad de personas bajo demanda." },
      { key: "transpMercancias",emoji: "📦", label: "Transporte mercancías",  color: "#0ea5e9", progress: 0,  desc: "Envío y recepción de mercancías." },
      { key: "ultimaMilla",     emoji: "🏠", label: "Última milla",           color: "#0ea5e9", progress: 0,  desc: "Entrega final al destinatario." },
      { key: "rutasInt",        emoji: "🧠", label: "Rutas inteligentes",     color: "#0ea5e9", progress: 20, desc: "Optimización de rutas con IA." },
      { key: "agendaRutas",     emoji: "📅", label: "Agenda y rutas",         color: "#0ea5e9", progress: 60, desc: "Planificación de rutas y jornadas." },
      { key: "zonasTarifas",    emoji: "💶", label: "Zonas y tarifas",        color: "#0ea5e9", progress: 50, desc: "Gestión de zonas de cobertura y precios." },
      { key: "compartirRutas",  emoji: "🔄", label: "Compartir rutas",        color: "#0ea5e9", progress: 0,  desc: "Motor transversal — compartir recorridos." },
      { key: "flotas",          emoji: "🚚", label: "Flotas",                 color: "#0ea5e9", progress: 0,  desc: "Gestión de flota de vehículos." },
      { key: "almacenes",       emoji: "🏭", label: "Almacenes",              color: "#0ea5e9", progress: 0,  desc: "Control de almacenes y stock." },
      { key: "gps",             emoji: "📡", label: "Seguimiento GPS",        color: "#0ea5e9", progress: 0,  desc: "Trazabilidad en tiempo real." },
      { key: "optIA",           emoji: "🤖", label: "Optimización IA",        color: "#0ea5e9", progress: 0,  desc: "IA para eficiencia logística." },
      { key: "transpCompL",     emoji: "🚌", label: "Transporte compartido",  color: "#0ea5e9", progress: 0,  desc: "Motor transversal — viajes compartidos." },
      { key: "uberChildrenL",   emoji: "🚸", label: "Uber Children conexión", color: "#0ea5e9", progress: 0,  desc: "Enlace con el módulo Uber Children de Humanity." },
    ],
  },

  /* ══════════════════════════════════════════════════════
     6. GO IA
  ══════════════════════════════════════════════════════ */
  {
    key: "ia", emoji: "🟡", label: "GO IA", color: "#f59e0b", progress: 13,
    desc: "Motor de interpretación, automatización y sugerencias.",
    children: [
      { key: "interpretacion", emoji: "🔮", label: "Interpretación",     color: "#f59e0b", progress: 30, desc: "Análisis e interpretación de datos." },
      { key: "automatizacion", emoji: "⚙️", label: "Automatizaciones",   color: "#f59e0b", progress: 20, desc: "Flujos y acciones automáticas." },
      { key: "sugerencias",    emoji: "💡", label: "Sugerencias",         color: "#f59e0b", progress: 25, desc: "Recomendaciones personalizadas." },
      { key: "prediccion",     emoji: "📈", label: "Predicción",          color: "#f59e0b", progress: 5,  desc: "Modelos predictivos de comportamiento." },
      { key: "asistente",      emoji: "🤖", label: "Ayudante personal",   color: "#f59e0b", progress: 10, desc: "IA personal integrada en GO." },
      { key: "iaEmpresarial",  emoji: "🏢", label: "IA empresarial",      color: "#f59e0b", progress: 5,  desc: "IA orientada a procesos de negocio." },
      { key: "iaEtica",        emoji: "👽", label: "IA ética",            color: "#f59e0b", progress: 0,  desc: "Supervisión ética de modelos IA." },
      { key: "iaLogistica",    emoji: "🚛", label: "IA logística",        color: "#f59e0b", progress: 0,  desc: "IA para optimización logística." },
      { key: "iaReservas",     emoji: "📆", label: "IA de reservas",      color: "#f59e0b", progress: 0,  desc: "Asistente de reservas inteligente." },
    ],
  },

  /* ══════════════════════════════════════════════════════
     7. GO NEGOCIO
  ══════════════════════════════════════════════════════ */
  {
    key: "negocio", emoji: "💰", label: "GO NEGOCIO", color: "#C4883A", progress: 10,
    desc: "Monetización, facturación y control económico.",
    children: [
      { key: "suscripciones",  emoji: "🔄", label: "Suscripciones",         color: "#C4883A", progress: 20, desc: "Modelos de suscripción por módulo." },
      { key: "facturacion",    emoji: "🧾", label: "Facturación",            color: "#C4883A", progress: 10, desc: "Emisión y gestión de facturas." },
      { key: "pagos",          emoji: "💳", label: "Pagos",                  color: "#C4883A", progress: 20, desc: "Pasarela de cobros integrada." },
      { key: "modContratados", emoji: "📦", label: "Módulos contratados",    color: "#C4883A", progress: 15, desc: "Gestión de módulos activos por empresa." },
      { key: "comisiones",     emoji: "💹", label: "Comisiones",             color: "#C4883A", progress: 5,  desc: "Cálculo y reparto de comisiones." },
      { key: "licencias",      emoji: "📜", label: "Licencias",              color: "#C4883A", progress: 0,  desc: "Gestión de licencias de uso." },
      { key: "inversionMod",   emoji: "💎", label: "Inversión por módulos",  color: "#C4883A", progress: 0,  desc: "Participación inversora por módulo." },
      { key: "participaciones", emoji: "🗺️", label: "Participaciones por zona",color: "#C4883A",progress: 0, desc: "Inversión y retorno por zona geográfica." },
      { key: "costes",         emoji: "📉", label: "Costes por módulo",      color: "#C4883A", progress: 0,  desc: "Control de costes por módulo." },
    ],
  },
];
export type RoadmapBoardOrigin = {id:string;parentId:string|null;name:string;description:string;module:string};
export function roadmapBoardOrigins(nodes:GoRoadmapNode[]=GO_ROADMAP_TREE,parent:string|null=null,module=""):RoadmapBoardOrigin[] {
 return nodes.flatMap(n=>{const id=parent?parent+"/"+n.key:n.key;return [{id,parentId:parent,name:n.label,description:n.desc,module:module||n.key},...roadmapBoardOrigins(n.children||[],id,module||n.key)];});
}
