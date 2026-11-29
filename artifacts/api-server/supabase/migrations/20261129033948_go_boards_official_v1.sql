-- Authorized additive installation. No existing GO task, reservation, membership or company row changes.
-- No board data existed at the read-only preflight; history below is the recoverable logical copy of every revision.
create schema go_boards_private;
revoke all on schema go_boards_private from public,anon,authenticated,service_role;
create function go_boards_private.authorized() returns boolean language sql stable security invoker set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.admin_memberships m where m.user_id=auth.uid() and m.active
   and ((m.level='owner' and m.permissions <@ array['admin.access','development','diagnostics','maintenance','memberships.manage','ownership.manage']::text[])
    or (m.level='technical' and m.permissions @> array['admin.access']::text[] and m.permissions <@ array['admin.access','development','diagnostics','maintenance']::text[])))
$$;
create table public.go_board_documents (
 id uuid primary key, owner_user_id uuid not null references auth.users(id) on delete restrict,
 profile text not null default 'ADMIN' check(profile='ADMIN'), version integer not null check(version>0),
 document jsonb not null, deleted boolean not null default false, updated_at timestamptz not null default now(),
 check(document->>'id'=id::text and document->>'ownerUserId'=owner_user_id::text and document->>'profile'=profile
   and document->>'version'=version::text)
);
create index go_boards_owner_order on public.go_board_documents(owner_user_id,deleted,((document->>'archived')::boolean),((document->>'position')::double precision),id);
create unique index go_boards_roadmap_origin on public.go_board_documents(owner_user_id,(document->'origin'->>'id')) where document->'origin'->>'kind'='roadmap';
create unique index go_boards_import_origin on public.go_board_documents(owner_user_id,(document->'importedFrom'->>'format'),(document->'importedFrom'->>'id')) where document ? 'importedFrom';
create table public.go_board_history (
 board_id uuid not null references public.go_board_documents(id) on delete restrict, version integer not null,
 owner_user_id uuid not null references auth.users(id) on delete restrict, actor_user_id uuid not null references auth.users(id) on delete restrict,
 document jsonb not null, created_at timestamptz not null default now(), primary key(board_id,version)
);
create index go_board_history_owner on public.go_board_history(owner_user_id,board_id,version desc);
create index go_board_history_actor on public.go_board_history(actor_user_id);
create table public.go_board_preferences (
 owner_user_id uuid primary key references auth.users(id) on delete restrict, revision integer not null default 0,
 preferences jsonb not null, updated_at timestamptz not null default now()
);
create table public.go_board_roadmap_origins (
 id text primary key, parent_id text, name text not null, description text not null, module text not null,
 source text not null default 'GO_ROADMAP_TREE', source_version text not null default '008e9eec32b80f6a16442ff175366f1ad01f79b1'
);
insert into public.go_board_roadmap_origins(id,parent_id,name,description,module) values
('humanity',null,'GO HUMANITY','Calidad de vida, cooperación ciudadana y cohesión social.','humanity'),
('humanity/vulnerabilidad','humanity','Vulnerabilidad','Ayuda a personas en situaciones difíciles y coordinación de recursos.','humanity'),
('humanity/vulnerabilidad/observatory','humanity/vulnerabilidad','GO Observatory','Observatorio mundial de necesidades, riesgos y oportunidades. Detecta dónde hace falta actuar sin intervenir directamente.','humanity'),
('humanity/vulnerabilidad/observatory/obs_sinHogar','humanity/vulnerabilidad/observatory','Personas sin hogar','Detección de personas sin hogar en tiempo real.','humanity'),
('humanity/vulnerabilidad/observatory/obs_hambre','humanity/vulnerabilidad/observatory','Hambre','Zonas con inseguridad alimentaria detectada.','humanity'),
('humanity/vulnerabilidad/observatory/obs_conflictos','humanity/vulnerabilidad/observatory','Lugares conflictivos','Mapeo de zonas de riesgo y conflicto.','humanity'),
('humanity/vulnerabilidad/observatory/obs_mayores','humanity/vulnerabilidad/observatory','Personas mayores solas','Indicadores de aislamiento en personas mayores.','humanity'),
('humanity/vulnerabilidad/observatory/obs_urgentes','humanity/vulnerabilidad/observatory','Necesidades urgentes','Canal de necesidades críticas detectadas.','humanity'),
('humanity/vulnerabilidad/observatory/obs_recursos','humanity/vulnerabilidad/observatory','Recursos disponibles','Mapa de recursos sociales disponibles.','humanity'),
('humanity/vulnerabilidad/observatory/obs_excedentes','humanity/vulnerabilidad/observatory','Excedentes','Excedentes materiales y alimentarios localizados.','humanity'),
('humanity/vulnerabilidad/observatory/obs_donaciones','humanity/vulnerabilidad/observatory','Donaciones disponibles','Donaciones activas pendientes de asignación.','humanity'),
('humanity/vulnerabilidad/observatory/obs_alertas','humanity/vulnerabilidad/observatory','Alertas ciudadanas','Alertas reportadas por la comunidad.','humanity'),
('humanity/vulnerabilidad/observatory/obs_oport','humanity/vulnerabilidad/observatory','Oportunidades sociales','Oportunidades de intervención social detectadas.','humanity'),
('humanity/vulnerabilidad/observatory/obs_catastrofes','humanity/vulnerabilidad/observatory','Catástrofes','Seguimiento de emergencias y catástrofes.','humanity'),
('humanity/vulnerabilidad/observatory/obs_salud','humanity/vulnerabilidad/observatory','Salud','Indicadores de salud pública por zona.','humanity'),
('humanity/vulnerabilidad/observatory/obs_transporte','humanity/vulnerabilidad/observatory','Transporte','Carencias de movilidad y transporte.','humanity'),
('humanity/vulnerabilidad/observatory/obs_desempleo','humanity/vulnerabilidad/observatory','Desempleo','Tasas y focos de desempleo detectados.','humanity'),
('humanity/vulnerabilidad/observatory/obs_eticos','humanity/vulnerabilidad/observatory','Indicadores éticos','Métricas de equidad y justicia social.','humanity'),
('humanity/vulnerabilidad/observatory/obs_medioamb','humanity/vulnerabilidad/observatory','Indicadores medioambientales','Impacto ambiental y sostenibilidad.','humanity'),
('humanity/vulnerabilidad/observatory/obs_ia','humanity/vulnerabilidad/observatory','IA predictiva','Modelos predictivos de necesidades futuras.','humanity'),
('humanity/vulnerabilidad/observatory/obs_mapa','humanity/vulnerabilidad/observatory','Mapa mundial','Vista global unificada del observatorio.','humanity'),
('humanity/vulnerabilidad/sinHogar','humanity/vulnerabilidad','Personas sin hogar','Localización y apoyo a personas sin hogar.','humanity'),
('humanity/vulnerabilidad/hambre','humanity/vulnerabilidad','Hambre','Zonas con inseguridad alimentaria y distribución de alimentos.','humanity'),
('humanity/vulnerabilidad/conflictos','humanity/vulnerabilidad','Lugares conflictivos','Mapa colaborativo de zonas de riesgo y conflicto.','humanity'),
('humanity/vulnerabilidad/mayoresSolos','humanity/vulnerabilidad','Personas mayores solas','Apoyo y acompañamiento a mayores en situación de soledad.','humanity'),
('humanity/vulnerabilidad/necesidades','humanity/vulnerabilidad','Necesidades urgentes','Canal de necesidades críticas e inmediatas.','humanity'),
('humanity/vulnerabilidad/recursos','humanity/vulnerabilidad','Recursos disponibles','Mapa de recursos sociales disponibles para asignación.','humanity'),
('humanity/vulnerabilidad/excedentes','humanity/vulnerabilidad','Excedentes','Excedentes materiales y alimentarios listos para redistribuir.','humanity'),
('humanity/vulnerabilidad/donaciones','humanity/vulnerabilidad','Donaciones disponibles','Gestión de donaciones económicas y en especie.','humanity'),
('humanity/vulnerabilidad/alertas','humanity/vulnerabilidad','Alertas ciudadanas','Sistema de alertas reportadas por la comunidad.','humanity'),
('humanity/vulnerabilidad/oportunidades','humanity/vulnerabilidad','Oportunidades sociales','Oportunidades de intervención social detectadas por Observatory.','humanity'),
('humanity/vulnerabilidad/salud','humanity/vulnerabilidad','Salud','Indicadores de salud pública y acceso a atención médica.','humanity'),
('humanity/vulnerabilidad/transporte','humanity/vulnerabilidad','Transporte','Carencias de movilidad y acceso al transporte.','humanity'),
('humanity/vulnerabilidad/desempleo','humanity/vulnerabilidad','Desempleo','Tasas y focos de desempleo para intervención.','humanity'),
('humanity/vulnerabilidad/catastrofes','humanity/vulnerabilidad','Catástrofes','Emergencias, catástrofes naturales y respuesta humanitaria.','humanity'),
('humanity/vulnerabilidad/eticos','humanity/vulnerabilidad','Indicadores éticos','Métricas de equidad, justicia social y bienestar.','humanity'),
('humanity/vulnerabilidad/medioamb','humanity/vulnerabilidad','Indicadores medioambientales','Impacto ambiental, contaminación y sostenibilidad.','humanity'),
('humanity/vulnerabilidad/iaPredict','humanity/vulnerabilidad','IA predictiva','Modelos predictivos de necesidades futuras alimentados por Observatory.','humanity'),
('humanity/vulnerabilidad/mapaMundial','humanity/vulnerabilidad','Mapa mundial','Vista global unificada — la pieza central de GO Observatory.','humanity'),
('humanity/etica','humanity','Ética ❤️👽55👽❤️','Reglas, principios y valores del ecosistema GO.','humanity'),
('humanity/etica/pilaresEticos','humanity/etica','Pilares fundamentales de ética','Base inicial pendiente de validación multidisciplinar.','humanity'),
('humanity/etica/principiosGO','humanity/etica','Principios GO','Fundamentos éticos que rigen todo GO.','humanity'),
('humanity/etica/protVuln','humanity/etica','Protección personas vulnerables','Protocolo especial para colectivos sensibles.','humanity'),
('humanity/etica/transparencia','humanity/etica','Transparencia','Claridad en algoritmos, datos y decisiones.','humanity'),
('humanity/etica/usoIA','humanity/etica','Uso responsable IA','Límites y criterios éticos para la IA GO.','humanity'),
('humanity/etica/derechos','humanity/etica','Derechos y deberes','Marco de derechos y obligaciones de usuarios.','humanity'),
('humanity/etica/bienestar','humanity/etica','Bienestar colectivo','Impacto positivo en el tejido social.','humanity'),
('humanity/etica/seguridad','humanity/etica','Seguridad','Protección de datos, privacidad y acceso.','humanity'),
('humanity/etica/indicadores','humanity/etica','Indicadores éticos','KPIs de ética y seguimiento continuo.','humanity'),
('humanity/etica/preguntasEticas','humanity/etica','Preguntas éticas por módulo','Checklist ético para cada funcionalidad.','humanity'),
('humanity/etica/consecuencias','humanity/etica','Consecuencias de acciones','Trazabilidad de impactos de cada decisión.','humanity'),
('humanity/vecinos','humanity','Vecinos','Red de vecinos y comunidad local.','humanity'),
('humanity/alertas','humanity','Alertas ciudadanas','Sistema de alertas de seguridad ciudadana.','humanity'),
('humanity/conflictos','humanity','Lugares conflictivos','Mapa colaborativo de zonas de riesgo.','humanity'),
('humanity/mayores','humanity','Ayuda personas mayores','Apoyo y acompañamiento a mayores.','humanity'),
('humanity/children','humanity','Uber Children','Transporte seguro de menores.','humanity'),
('humanity/ayudaVec','humanity','Ayuda vecinal','Apoyo entre vecinos del mismo barrio.','humanity'),
('humanity/objetosPerd','humanity','Objetos perdidos','Sistema de objetos perdidos y encontrados.','humanity'),
('humanity/transpComp','humanity','Transporte compartido','Compartir trayectos con vecinos.','humanity'),
('humanity/compartirH','humanity','Compartir','Motor transversal — compartir recursos.','humanity'),
('humanity/tengoQuieroH','humanity','Tengo / Quiero','Motor transversal — intercambio de necesidades.','humanity'),
('social',null,'GO SOCIAL','Actividades cotidianas y marketplace social.','social'),
('social/comida','social','Comida','Pedir comida a domicilio.','social'),
('social/cafe','social','Café','Reservar cafeterías y bares.','social'),
('social/viajes','social','Viajes','Planificación y reserva de viajes.','social'),
('social/fiesta','social','Fiesta','Organización de eventos y fiestas.','social'),
('social/deportes','social','Deportes','Instalaciones y actividades deportivas.','social'),
('social/marketplace','social','Marketplace','Compraventa entre particulares.','social'),
('social/actividades','social','Actividades','Ocio y actividades culturales.','social'),
('social/eventos','social','Eventos','Descubrir y asistir a eventos.','social'),
('social/compras','social','Compras','Compras en tiendas locales.','social'),
('social/otro','social','Otro','Categoría abierta.','social'),
('social/compartirS','social','Compartir','Motor transversal — compartir recursos.','social'),
('social/tengoQuieroS','social','Tengo / Quiero','Motor transversal — intercambio de necesidades.','social'),
('comunicacion',null,'GO COMUNICACIÓN','Relación entre personas, empresas y grupos.','comunicacion'),
('comunicacion/chat','comunicacion','Chat','Mensajería directa e instantánea.','comunicacion'),
('comunicacion/contactos','comunicacion','Contactos','Libreta de contactos integrada.','comunicacion'),
('comunicacion/notas','comunicacion','Notas','Notas personales y compartidas.','comunicacion'),
('comunicacion/reuniones','comunicacion','Reuniones','Videollamadas y reuniones virtuales.','comunicacion'),
('comunicacion/traduccion','comunicacion','Traducción automática','Traducción en tiempo real de mensajes.','comunicacion'),
('comunicacion/grupos','comunicacion','Grupos','Grupos de conversación y equipos.','comunicacion'),
('comunicacion/multinivel','comunicacion','Multinivel','Comunicación multi-nivel jerárquico.','comunicacion'),
('comunicacion/enviosMas','comunicacion','Envíos masivos','Notificaciones y mensajes masivos.','comunicacion'),
('comunicacion/iaConv','comunicacion','IA conversacional','Asistente IA integrado en el chat.','comunicacion'),
('empresa',null,'GO EMPRESA','Ecosistema superior de actividad empresarial.','empresa'),
('empresa/servicios','empresa','GO Servicios','Servicios para particulares y empresas.','empresa'),
('empresa/servicios/peluquerias','empresa/servicios','Peluquerías','Reservas en peluquerías y barberías.','empresa'),
('empresa/servicios/restaurantes','empresa/servicios','Restaurantes','Reservas en restaurantes.','empresa'),
('empresa/servicios/hoteles','empresa/servicios','Hoteles','Reservas y gestión hotelera.','empresa'),
('empresa/servicios/clinicas','empresa/servicios','Clínicas','Citas médicas y clínicas.','empresa'),
('empresa/servicios/gimnasios','empresa/servicios','Gimnasios','Reservas de instalaciones deportivas.','empresa'),
('empresa/servicios/autonomos','empresa/servicios','Profesionales autónomos','Directorio de profesionales independientes.','empresa'),
('empresa/servicios/domicilio','empresa/servicios','Servicios a domicilio','Servicios que van al cliente.','empresa'),
('empresa/servicios/svcEmpresas','empresa/servicios','Servicios para empresas','B2B de servicios profesionales.','empresa'),
('empresa/servicios/reservasSvc','empresa/servicios','Reservas de servicios','Motor de reservas integrado.','empresa'),
('empresa/servicios/prl','empresa/servicios','GO PRL','Prevención de riesgos laborales.','empresa'),
('empresa/servicios/prl/extintores','empresa/servicios/prl','Extintores','Control y revisión de extintores.','empresa'),
('empresa/servicios/prl/epi','empresa/servicios/prl','EPI','Gestión de equipos de protección individual.','empresa'),
('empresa/servicios/prl/auditorias','empresa/servicios/prl','Auditorías','Auditorías de seguridad periódicas.','empresa'),
('empresa/servicios/prl/senializacion','empresa/servicios/prl','Señalización','Señalización de riesgos y seguridad.','empresa'),
('empresa/servicios/prl/salidas','empresa/servicios/prl','Salidas de emergencia','Control de vías de evacuación.','empresa'),
('empresa/servicios/prl/planesEvac','empresa/servicios/prl','Planes de evacuación','Planes y simulacros de evacuación.','empresa'),
('empresa/servicios/prl/formacion','empresa/servicios/prl','Formación','Formación en PRL para empleados.','empresa'),
('empresa/servicios/prl/revisiones','empresa/servicios/prl','Revisiones','Revisiones periódicas reglamentarias.','empresa'),
('empresa/servicios/prl/docPRL','empresa/servicios/prl','Documentación PRL','Gestión documental de PRL.','empresa'),
('empresa/servicios/prl/clientesPRL','empresa/servicios/prl','Empresas cliente PRL','Cartera de clientes del servicio PRL.','empresa'),
('empresa/industry','empresa','GO Industry','Procesos industriales y producción.','empresa'),
('empresa/industry/produccion','empresa/industry','Producción','Control de producción y líneas.','empresa'),
('empresa/industry/mantenimiento','empresa/industry','Mantenimiento','Gestión de mantenimiento industrial.','empresa'),
('empresa/industry/logInterna','empresa/industry','Logística interna','Movimiento interno de materiales.','empresa'),
('empresa/industry/sensores','empresa/industry','Sensores','Red de sensores industriales.','empresa'),
('empresa/industry/alarmas','empresa/industry','Alarmas','Sistema de alarmas de planta.','empresa'),
('empresa/industry/kpis','empresa/industry','KPIs','Indicadores clave de producción.','empresa'),
('empresa/industry/planos','empresa/industry','Planos industriales','Planos y esquemas de instalaciones.','empresa'),
('empresa/industry/averias','empresa/industry','Averías predictivas','Mantenimiento predictivo por IA.','empresa'),
('empresa/industry/materias','empresa/industry','Materias primas','Control de stock de materias primas.','empresa'),
('empresa/industry/capacidad','empresa/industry','Capacidad productiva','Análisis de capacidad de producción.','empresa'),
('empresa/industry/compartirI','empresa/industry','Compartir','Motor transversal — compartir recursos.','empresa'),
('empresa/industry/tengoQuieroI','empresa/industry','Tengo / Quiero','Motor transversal — intercambio.','empresa'),
('empresa/reservasEmp','empresa','Reservas empresa','Motor de reservas para negocios.','empresa'),
('empresa/rutasEmp','empresa','Rutas empresa','Gestión de rutas y repartos.','empresa'),
('empresa/crm','empresa','CRM','Gestión de clientes y relaciones.','empresa'),
('empresa/docEmp','empresa','Documentación','Gestión documental empresarial.','empresa'),
('empresa/b2b','empresa','Marketplace B2B','Compraventa entre empresas.','empresa'),
('empresa/comprasEmp','empresa','Compras empresa','Gestión de compras corporativas.','empresa'),
('empresa/compartirE','empresa','Compartir','Motor transversal — compartir recursos entre empresas del ecosistema.','empresa'),
('empresa/tengoQuieroE','empresa','Tengo / Quiero','Motor transversal — intercambio.','empresa'),
('logistica',null,'GO LOGÍSTICA','Mueve personas, productos, materias primas y servicios entre todos los módulos.','logistica'),
('logistica/transpPersonas','logistica','Transporte personas','Movilidad de personas bajo demanda.','logistica'),
('logistica/transpMercancias','logistica','Transporte mercancías','Envío y recepción de mercancías.','logistica'),
('logistica/ultimaMilla','logistica','Última milla','Entrega final al destinatario.','logistica'),
('logistica/rutasInt','logistica','Rutas inteligentes','Optimización de rutas con IA.','logistica'),
('logistica/agendaRutas','logistica','Agenda y rutas','Planificación de rutas y jornadas.','logistica'),
('logistica/zonasTarifas','logistica','Zonas y tarifas','Gestión de zonas de cobertura y precios.','logistica'),
('logistica/compartirRutas','logistica','Compartir rutas','Motor transversal — compartir recorridos.','logistica'),
('logistica/flotas','logistica','Flotas','Gestión de flota de vehículos.','logistica'),
('logistica/almacenes','logistica','Almacenes','Control de almacenes y stock.','logistica'),
('logistica/gps','logistica','Seguimiento GPS','Trazabilidad en tiempo real.','logistica'),
('logistica/optIA','logistica','Optimización IA','IA para eficiencia logística.','logistica'),
('logistica/transpCompL','logistica','Transporte compartido','Motor transversal — viajes compartidos.','logistica'),
('logistica/uberChildrenL','logistica','Uber Children conexión','Enlace con el módulo Uber Children de Humanity.','logistica'),
('ia',null,'GO IA','Motor de interpretación, automatización y sugerencias.','ia'),
('ia/interpretacion','ia','Interpretación','Análisis e interpretación de datos.','ia'),
('ia/automatizacion','ia','Automatizaciones','Flujos y acciones automáticas.','ia'),
('ia/sugerencias','ia','Sugerencias','Recomendaciones personalizadas.','ia'),
('ia/prediccion','ia','Predicción','Modelos predictivos de comportamiento.','ia'),
('ia/asistente','ia','Ayudante personal','IA personal integrada en GO.','ia'),
('ia/iaEmpresarial','ia','IA empresarial','IA orientada a procesos de negocio.','ia'),
('ia/iaEtica','ia','IA ética','Supervisión ética de modelos IA.','ia'),
('ia/iaLogistica','ia','IA logística','IA para optimización logística.','ia'),
('ia/iaReservas','ia','IA de reservas','Asistente de reservas inteligente.','ia'),
('negocio',null,'GO NEGOCIO','Monetización, facturación y control económico.','negocio'),
('negocio/suscripciones','negocio','Suscripciones','Modelos de suscripción por módulo.','negocio'),
('negocio/facturacion','negocio','Facturación','Emisión y gestión de facturas.','negocio'),
('negocio/pagos','negocio','Pagos','Pasarela de cobros integrada.','negocio'),
('negocio/modContratados','negocio','Módulos contratados','Gestión de módulos activos por empresa.','negocio'),
('negocio/comisiones','negocio','Comisiones','Cálculo y reparto de comisiones.','negocio'),
('negocio/licencias','negocio','Licencias','Gestión de licencias de uso.','negocio'),
('negocio/inversionMod','negocio','Inversión por módulos','Participación inversora por módulo.','negocio'),
('negocio/participaciones','negocio','Participaciones por zona','Inversión y retorno por zona geográfica.','negocio'),
('negocio/costes','negocio','Costes por módulo','Control de costes por módulo.','negocio');
alter table public.go_board_documents enable row level security;
alter table public.go_board_history enable row level security;
alter table public.go_board_preferences enable row level security;
alter table public.go_board_roadmap_origins enable row level security;
revoke all on public.go_board_documents,public.go_board_history,public.go_board_preferences,public.go_board_roadmap_origins from public,anon,authenticated,service_role;
grant select on public.go_board_documents,public.go_board_history,public.go_board_preferences,public.go_board_roadmap_origins to authenticated;
create policy boards_read on public.go_board_documents for select to authenticated using(owner_user_id=(select auth.uid()) and (select go_boards_private.authorized()));
create policy boards_history_read on public.go_board_history for select to authenticated using(owner_user_id=(select auth.uid()) and (select go_boards_private.authorized()));
create policy boards_preferences_read on public.go_board_preferences for select to authenticated using(owner_user_id=(select auth.uid()) and (select go_boards_private.authorized()));
create policy boards_roadmap_read on public.go_board_roadmap_origins for select to authenticated using((select go_boards_private.authorized()));

create function go_boards_private.validate(d jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare c jsonb; col jsonb; e jsonb; v text; r text; uid uuid:=auth.uid();
begin
 if d is null or not (d ?& array['id','ownerUserId','profile','version','name','description','cover','archived','position','columns','cards','view','anchorDate'])
  or jsonb_typeof(d->'name') is distinct from 'string' or jsonb_typeof(d->'description') is distinct from 'string'
  or (d ? 'removed' and jsonb_typeof(d->'removed') is distinct from 'boolean')
  or octet_length(d::text)>2000000 or d->>'ownerUserId' is distinct from uid::text
  or d->>'profile' is distinct from 'ADMIN' or length(btrim(d->>'name')) not between 1 and 160
  or coalesce(length(d->>'description'),10001)>10000
  or jsonb_typeof(d->'columns') is distinct from 'array' or jsonb_typeof(d->'cards') is distinct from 'array'
  or jsonb_typeof(d->'position') is distinct from 'number' or jsonb_typeof(d->'archived') is distinct from 'boolean'
  or coalesce(d->>'view','') not in ('columns','days','week','month','undated')
  or coalesce(d->>'anchorDate','') !~ '^\d{4}-\d{2}-\d{2}$'
  then raise exception 'Invalid board document' using errcode='22023'; end if;
 perform (d->>'id')::uuid; perform (d->>'anchorDate')::date;
 if exists(select 1 from public.go_board_documents b where b.id=(d->>'id')::uuid and b.owner_user_id<>uid) then
  raise exception 'Board unavailable' using errcode='42501'; end if;
 for r in select value from unnest(array[d->>'cover',d->'background'->>'photo']) value where value is not null loop
  if r not like 'data:image/%' and r !~ ('^go-board-media:'||uid||'/'||(d->>'id')||'/[0-9a-f-]{36}\.(jpeg|png|webp)$')
   then raise exception 'Invalid private image reference' using errcode='22023'; end if;
  if r like 'data:image/%' and (length(r)>900000 or r !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')
   then raise exception 'Invalid image' using errcode='22023'; end if;
 end loop;
 if d ? 'background' and (coalesce(d->'background'->>'theme','') not in ('go','community','spaces','planning','humanity','economy')) then
  raise exception 'Invalid background' using errcode='22023'; end if;
 if d ? 'origin' and not exists(select 1 from public.go_board_roadmap_origins o where o.id=d->'origin'->>'id'
  and o.parent_id is not distinct from d->'origin'->>'parentId' and o.module=d->'origin'->>'module' and d->'origin'->>'kind'='roadmap') then
  raise exception 'Unknown roadmap origin' using errcode='22023'; end if;
 if (select count(*)<>count(distinct x->>'id') from jsonb_array_elements(d->'columns') x)
  or (select count(*)<>count(distinct x->'entry'->>'id') from jsonb_array_elements(d->'cards') x) then
  raise exception 'Duplicate identities' using errcode='22023'; end if;
 for col in select value from jsonb_array_elements(d->'columns') loop
  perform (col->>'id')::uuid;
  if not(col ?& array['id','title','archived']) or jsonb_typeof(col->'id') is distinct from 'string' or jsonb_typeof(col->'title') is distinct from 'string'
   or length(btrim(col->>'title')) not between 1 and 120 or jsonb_typeof(col->'archived') is distinct from 'boolean' then
   raise exception 'Invalid column' using errcode='22023'; end if;
 end loop;
 for c in select value from jsonb_array_elements(d->'cards') loop
  e:=c->'entry'; v:=coalesce(e->>'dateISO','');
  if e is null or not(e ?& array['id','ownerUserId','taskContext','actionContext','kind','type','notes','dateISO','time','estado'])
   or exists(select 1 from unnest(array['intentKey','intentLabel','color','place','date','dateISO','time','duration','contactName','phone']) field where jsonb_typeof(e->field) is distinct from 'string')
   or jsonb_typeof(e->'notes') is distinct from 'string' or jsonb_typeof(e->'id') is distinct from 'string'
   or e->>'ownerUserId' is distinct from uid::text or e->>'taskContext' is distinct from 'ADMIN'
   or e->>'actionContext' is distinct from 'ADMIN' or e->>'kind' is distinct from 'sent' or e->>'type' is distinct from 'TAREA'
   or e ? 'reservationId' or length(btrim(e->>'notes')) not between 1 and 500 or length(e->>'id') not between 1 and 160
   or coalesce(length(e->>'detail'),0)>30000 or jsonb_typeof(c->'calendarLinked') is distinct from 'boolean'
   or jsonb_typeof(c->'archived') is distinct from 'boolean'
   or coalesce(e->>'estado','') not in ('pendiente','aceptado','rechazado','propuesto','propuesta_pendiente')
   or coalesce(e->>'time','') !~ '^$|^([01]\d|2[0-3]):[0-5]\d$'
   or (v='' and coalesce(e->>'time','')<>'') or (v<>'' and v !~ '^\d{4}-\d{2}-\d{2}$')
   or not exists(select 1 from jsonb_array_elements(d->'columns') x where x->>'id'=c->>'columnId') then
   raise exception 'Invalid task identity, date or column' using errcode='22023'; end if;
  if v<>'' then perform v::date; end if;
  if e ? 'messages' then
   if jsonb_typeof(e->'messages') is distinct from 'array' then raise exception 'Invalid comments' using errcode='22023'; end if;
   if exists(select 1 from jsonb_array_elements(e->'messages') msg where msg->>'goId' is distinct from e->>'id'
    or length(msg->>'id') not between 1 and 160 or jsonb_typeof(msg->'text') is distinct from 'string' or length(msg->>'text')>30000
    or jsonb_typeof(msg->'createdAt') is distinct from 'number' or coalesce(msg->>'deliveryMode','') not in ('internal','whatsapp'))
    or (select count(*)<>count(distinct msg->>'id') from jsonb_array_elements(e->'messages') msg) then raise exception 'Invalid comment identity' using errcode='22023'; end if;
  end if;
  if exists(select 1 from public.go_board_documents b,jsonb_array_elements(b.document->'cards') x
    where b.owner_user_id=uid and b.id<>(d->>'id')::uuid and x->'entry'->>'id'=e->>'id') then
   raise exception 'Task already belongs to another board' using errcode='22023'; end if;
 end loop;
end $$;
create function go_boards_private.save(p_document jsonb,p_expected integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); old public.go_board_documents; d jsonb; bid uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(714082601);
 if not go_boards_private.authorized() then raise exception 'Administrator required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,47));
 if p_expected is null or p_expected<0 or p_document->>'version' is distinct from p_expected::text then
  raise exception 'Expected revision required' using errcode='22023'; end if;
 bid:=(p_document->>'id')::uuid;
 select * into old from public.go_board_documents where id=bid and owner_user_id=uid for update;
 -- Lost HTTP acknowledgement: an identical retry returns its already committed revision.
 if found and old.version=p_expected+1 and old.document-'version'=p_document-'version' then return old.document; end if;
 if coalesce(old.version,0)<>p_expected then raise exception 'Board changed' using errcode='PT409'; end if;
 perform go_boards_private.validate(p_document);
 if old.document ? 'origin' and old.document->'origin' is distinct from p_document->'origin' then
  raise exception 'Roadmap identity is immutable' using errcode='22023'; end if;
 if old.document ? 'importedFrom' and old.document->'importedFrom' is distinct from p_document->'importedFrom' then
  raise exception 'Import identity is immutable' using errcode='22023'; end if;
 d:=jsonb_set(p_document,'{version}',to_jsonb(p_expected+1));
 insert into public.go_board_documents(id,owner_user_id,version,document,deleted)
  values(bid,uid,p_expected+1,d,coalesce((d->>'removed')::boolean,false)) on conflict(id) do update
  set document=excluded.document,version=excluded.version,deleted=excluded.deleted,updated_at=now() where go_board_documents.owner_user_id=uid;
 if not found then raise exception 'Board unavailable' using errcode='42501'; end if;
 insert into public.go_board_history(board_id,version,owner_user_id,actor_user_id,document) values(bid,p_expected+1,uid,uid,d);
 return d;
end $$;
create function public.go_board_save(p_document jsonb,p_expected integer) returns jsonb language sql security invoker set search_path='' as $$
 select go_boards_private.save(p_document,p_expected)
$$;
create function public.go_board_calendar(p_offset integer default 0) returns setof jsonb language sql security invoker set search_path='' as $$
 select document from public.go_board_documents where owner_user_id=auth.uid() order by id limit 30 offset greatest(0,p_offset)
$$;
-- Version inventory avoids redownloading every task/photo on each foreground refresh.
create function public.go_board_sync(p_known jsonb) returns setof jsonb language sql security invoker set search_path='' as $$
 select document from public.go_board_documents where owner_user_id=auth.uid()
  and version>coalesce((p_known->>id::text)::integer,0) order by id limit 30
$$;
create function go_boards_private.remove(p_id uuid,p_expected integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare d jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(714082601);
 if not go_boards_private.authorized() then raise exception 'Administrator required' using errcode='42501'; end if;
 select document into d from public.go_board_documents where id=p_id and owner_user_id=auth.uid();
 if d is null then raise exception 'Board unavailable' using errcode='42501'; end if;
 if coalesce((d->>'removed')::boolean,false) and (d->>'version')::integer=p_expected+1 then return d; end if;
 if (d->>'version')::integer<>p_expected then raise exception 'Board changed' using errcode='PT409'; end if;
 return go_boards_private.save(jsonb_set(d,'{removed}','true'),p_expected);
end $$;
create function public.go_board_delete(p_id uuid,p_expected integer) returns jsonb language sql security invoker set search_path='' as $$select go_boards_private.remove(p_id,p_expected)$$;
create function go_boards_private.move_task(p_source uuid,p_target uuid,p_task text,p_column text,p_source_version integer,p_target_version integer,p_position integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare src jsonb; dst jsonb; card jsonb; list jsonb; n integer; uid uuid:=auth.uid();
begin
 perform pg_catalog.pg_advisory_xact_lock(714082601);
 if not go_boards_private.authorized() then raise exception 'Administrator required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,47));
 if p_source=p_target then raise exception 'Use card ordering inside the board' using errcode='22023'; end if;
 select document into src from public.go_board_documents where id=p_source and owner_user_id=uid and not deleted and version=p_source_version;
 select document into dst from public.go_board_documents where id=p_target and owner_user_id=uid and not deleted and version=p_target_version;
 if src is null or dst is null then raise exception 'Board changed or unavailable' using errcode='PT409'; end if;
 if not exists(select 1 from jsonb_array_elements(dst->'columns') c where c->>'id'=p_column and c->>'archived'='false') then
  raise exception 'Column unavailable' using errcode='22023'; end if;
 select value into card from jsonb_array_elements(src->'cards') where value->'entry'->>'id'=p_task;
 if card is null then raise exception 'Task unavailable' using errcode='22023'; end if;
 src:=jsonb_set(src,'{cards}',coalesce((select jsonb_agg(c order by ord) from jsonb_array_elements(src->'cards') with ordinality x(c,ord) where c->'entry'->>'id'<>p_task),'[]'));
 -- Save source first inside the SAME transaction to free the unique task identity; any target error rolls everything back.
 src:=go_boards_private.save(src,p_source_version);
 card:=jsonb_set(card,'{columnId}',to_jsonb(p_column));
 n:=coalesce(p_position,(select count(*)::integer from jsonb_array_elements(dst->'cards') c where c->>'columnId'=p_column));
 if n<0 or n>(select count(*) from jsonb_array_elements(dst->'cards') c where c->>'columnId'=p_column) then
  raise exception 'Invalid destination position' using errcode='22023'; end if;
 -- Exact position within the destination column, stable relative order for all other cards.
 select coalesce(jsonb_agg(c order by seq),'[]') into list from (
  select c,ord::numeric as seq from jsonb_array_elements(dst->'cards') with ordinality a(c,ord)
  union all select card,coalesce((select ord-0.5 from jsonb_array_elements(dst->'cards') with ordinality a(c,ord)
   where c->>'columnId'=p_column order by ord offset n limit 1),jsonb_array_length(dst->'cards')+0.5)
 ) ordered;
 dst:=go_boards_private.save(jsonb_set(dst,'{cards}',list),p_target_version);
 return jsonb_build_object('source',src,'target',dst);
end $$;
create function public.go_board_move_task(p_source uuid,p_target uuid,p_task text,p_column text,p_source_version integer,p_target_version integer,p_position integer default null)
returns jsonb language sql security invoker set search_path='' as $$select go_boards_private.move_task(p_source,p_target,p_task,p_column,p_source_version,p_target_version,p_position)$$;
create function go_boards_private.preferences(p_expected integer,p_preferences jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.go_board_preferences;
begin
 perform pg_catalog.pg_advisory_xact_lock(714082601);
 if not go_boards_private.authorized() then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_expected is null or p_expected<0 or jsonb_typeof(p_preferences->'grid') is distinct from 'boolean'
  or coalesce(p_preferences->>'archive','') not in ('false','true','all') or (select count(*) from jsonb_object_keys(p_preferences))<>2 then
  raise exception 'Invalid preferences' using errcode='22023'; end if;
 select * into r from public.go_board_preferences where owner_user_id=auth.uid() for update;
 if r.revision=p_expected+1 and r.preferences=p_preferences then return to_jsonb(r); end if;
 if coalesce(r.revision,0)<>p_expected then raise exception 'Preferences changed' using errcode='PT409'; end if;
 insert into public.go_board_preferences(owner_user_id,revision,preferences) values(auth.uid(),p_expected+1,p_preferences)
 on conflict(owner_user_id) do update set revision=excluded.revision,preferences=excluded.preferences,updated_at=now() returning * into r;
 return to_jsonb(r);
end $$;
create function public.go_board_preferences_set(p_expected integer,p_preferences jsonb) returns jsonb language sql security invoker set search_path='' as $$select go_boards_private.preferences(p_expected,p_preferences)$$;
create function go_boards_private.roadmap_create(p_ids jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.go_board_roadmap_origins; existing public.go_board_documents; d jsonb; result jsonb:='[]'; bid uuid; col uuid; pos double precision;
begin
 perform pg_catalog.pg_advisory_xact_lock(714082601);
 if not go_boards_private.authorized() then raise exception 'Administrator required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,47));
 if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids)=0
  or exists(select 1 from jsonb_array_elements_text(p_ids) x where not exists(select 1 from public.go_board_roadmap_origins r where r.id=x)) then
  raise exception 'Select canonical origins' using errcode='22023'; end if;
 select coalesce(max((document->>'position')::double precision),0) into pos from public.go_board_documents where owner_user_id=auth.uid();
 for o in select * from public.go_board_roadmap_origins where id in(select jsonb_array_elements_text(p_ids)) order by id loop
  select * into existing from public.go_board_documents where owner_user_id=auth.uid() and document->'origin'->>'id'=o.id;
  if found then result:=result||jsonb_build_array(jsonb_build_object('id',existing.id,'origin',o.id,'created',false,'removed',existing.deleted));
  else
   bid:=gen_random_uuid(); col:=gen_random_uuid(); pos:=pos+1;
   d:=jsonb_build_object('id',bid,'ownerUserId',auth.uid(),'profile','ADMIN','name',o.name,'description',o.description,
    'cover',null,'archived',false,'version',0,'position',pos,'columns',jsonb_build_array(jsonb_build_object('id',col,'title','Por hacer','archived',false)),
    'cards','[]'::jsonb,'view','columns','anchorDate',current_date::text,'origin',jsonb_build_object('kind','roadmap','id',o.id,'parentId',o.parent_id,'module',o.module),
    'background',jsonb_build_object('theme',case when o.id ilike '%vecin%' then 'community' when o.id ilike '%espaci%' then 'spaces'
     when o.module='humanity' then 'humanity' when o.module='economia' then 'economy' else 'planning' end,'photo',null));
   perform go_boards_private.save(d,0);
   result:=result||jsonb_build_array(jsonb_build_object('id',bid,'origin',o.id,'created',true,'removed',false));
  end if;
 end loop;
 return result;
end $$;
create function public.go_board_roadmap_create(p_ids jsonb) returns jsonb language sql security invoker set search_path='' as $$select go_boards_private.roadmap_create(p_ids)$$;
create function go_boards_private.batch(p_documents jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare d jsonb; out_docs jsonb:='[]';
begin
 perform pg_catalog.pg_advisory_xact_lock(714082601);
 if not go_boards_private.authorized() then raise exception 'Administrator required' using errcode='42501'; end if;
 if jsonb_typeof(p_documents) is distinct from 'array' or octet_length(p_documents::text)>2000000 then raise exception 'Invalid import' using errcode='22023'; end if;
 for d in select value from jsonb_array_elements(p_documents) loop
  out_docs:=out_docs||jsonb_build_array(go_boards_private.save(d,(d->>'version')::integer));
 end loop;
 return out_docs;
end $$;
create function public.go_board_batch(p_documents jsonb) returns jsonb language sql security invoker set search_path='' as $$select go_boards_private.batch(p_documents)$$;
-- Scoped extension of GO's explicit prepare/review/confirm flow. It never executes from conversational text.
create table go_boards_private.proposals (
 id uuid primary key default gen_random_uuid(), owner_user_id uuid not null references auth.users(id) on delete restrict,
 context_id uuid not null references public.go_board_documents(id) on delete restrict,
 state text not null check(state in('prepared','submitted','cancelled')), documents jsonb not null,
 summary text not null, created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '15 minutes', result jsonb
);
create index go_board_proposals_owner on go_boards_private.proposals(owner_user_id,context_id,state);
alter table go_boards_private.proposals enable row level security;
revoke all on go_boards_private.proposals from public,anon,authenticated,service_role;
create function go_boards_private.proposal(p_operation text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p go_boards_private.proposals; d jsonb; saved jsonb; outcome jsonb:='[]'; uid uuid:=auth.uid();
begin
 perform pg_catalog.pg_advisory_xact_lock(714082601);
 if not go_boards_private.authorized() then raise exception 'Administrator required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,47));
 if p_operation='cancel' then
  update go_boards_private.proposals set state='cancelled',documents='[]',summary='' where owner_user_id=uid and state='prepared';return 'null'::jsonb;
 elsif p_operation='prepare' then
  if not exists(select 1 from public.go_board_documents where id=(p_payload->>'contextId')::uuid and owner_user_id=uid and not deleted)
   or jsonb_typeof(p_payload->'documents') is distinct from 'array' or jsonb_array_length(p_payload->'documents') not between 1 and 2
   or (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(p_payload->'documents'))
   or length(p_payload->>'summary') not between 1 and 60000 then raise exception 'Invalid proposal scope' using errcode='22023'; end if;
  for d in select value from jsonb_array_elements(p_payload->'documents') loop
   -- Cross-board moves are checked at atomic confirmation after source identity is freed.
   if d->>'ownerUserId' is distinct from uid::text or d->>'profile' is distinct from 'ADMIN' then raise exception 'Access denied' using errcode='42501'; end if;
  end loop;
  update go_boards_private.proposals set state='cancelled',documents='[]',summary='' where owner_user_id=uid and state='prepared';
  insert into go_boards_private.proposals(owner_user_id,context_id,state,documents,summary)
   values(uid,(p_payload->>'contextId')::uuid,'prepared',p_payload->'documents',p_payload->>'summary') returning * into p;
 elsif p_operation='current' then
  select * into p from go_boards_private.proposals where owner_user_id=uid and context_id=(p_payload->>'contextId')::uuid
   and state='prepared' and expires_at>now() order by created_at desc limit 1;
  if not found then return 'null'::jsonb; end if;
 elsif p_operation='confirm' then
  if p_payload->'confirmed' is distinct from 'true'::jsonb then raise exception 'Explicit confirmation required' using errcode='22023'; end if;
  select * into p from go_boards_private.proposals where id=(p_payload->>'id')::uuid and owner_user_id=uid for update;
  if not found then raise exception 'Proposal unavailable' using errcode='42501'; end if;
  if p.state='submitted' then return p.result; end if;
  if p.state<>'prepared' or p.expires_at<=now() then raise exception 'Proposal expired or cancelled' using errcode='PT409'; end if;
  if not exists(select 1 from public.go_board_documents where id=p.context_id and owner_user_id=uid and not deleted) then raise exception 'Context unavailable' using errcode='42501'; end if;
  for d in select value from jsonb_array_elements(p.documents) loop
   saved:=go_boards_private.save(d,(d->>'version')::integer);
   outcome:=outcome||jsonb_build_array(jsonb_build_object('id',saved->>'id','version',(saved->>'version')::integer));
  end loop;
  update go_boards_private.proposals set state='submitted',documents='[]',summary='',result=outcome where id=p.id;
  return outcome;
 else raise exception 'Unsupported board proposal operation' using errcode='22023'; end if;
 return jsonb_build_object('id',p.id,'contextId',p.context_id,'state',p.state,'summary',p.summary,'expiresAt',p.expires_at,
  'boardIds',(select jsonb_agg(item->>'id') from jsonb_array_elements(p.documents) item));
end $$;
create function public.go_board_proposal(p_operation text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select go_boards_private.proposal(p_operation,p_payload)$$;
-- Membership guards execute inside every mutating helper, including direct RPCs.
grant usage on schema go_boards_private to authenticated;
revoke all on all functions in schema go_boards_private from public,anon,authenticated,service_role;
grant execute on function go_boards_private.authorized() to authenticated;
grant execute on function go_boards_private.save(jsonb,integer),go_boards_private.remove(uuid,integer),
 go_boards_private.move_task(uuid,uuid,text,text,integer,integer,integer),go_boards_private.preferences(integer,jsonb),
 go_boards_private.roadmap_create(jsonb),go_boards_private.batch(jsonb),go_boards_private.proposal(text,jsonb) to authenticated;
revoke all on function public.go_board_sync(jsonb),public.go_board_save(jsonb,integer),public.go_board_calendar(integer),public.go_board_delete(uuid,integer),
 public.go_board_move_task(uuid,uuid,text,text,integer,integer,integer),public.go_board_preferences_set(integer,jsonb),public.go_board_roadmap_create(jsonb),public.go_board_batch(jsonb),public.go_board_proposal(text,jsonb) from public,anon,service_role;
grant execute on function public.go_board_sync(jsonb),public.go_board_save(jsonb,integer),public.go_board_calendar(integer),public.go_board_delete(uuid,integer),
 public.go_board_move_task(uuid,uuid,text,text,integer,integer,integer),public.go_board_preferences_set(integer,jsonb),public.go_board_roadmap_create(jsonb),public.go_board_batch(jsonb),public.go_board_proposal(text,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('go-board-media','go-board-media',false,2000000,array['image/jpeg','image/png','image/webp']);
create policy go_board_media_read on storage.objects for select to authenticated using(
 bucket_id='go-board-media' and split_part(name,'/',1)=(select auth.uid())::text and (select go_boards_private.authorized()));
create policy go_board_media_insert on storage.objects for insert to authenticated with check(
 bucket_id='go-board-media' and split_part(name,'/',1)=(select auth.uid())::text and (select go_boards_private.authorized())
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpeg|png|webp)$');
-- No object DELETE grant: history/recovery must retain references. Replacing/removing a photo changes the document only.
notify pgrst,'reload schema';
