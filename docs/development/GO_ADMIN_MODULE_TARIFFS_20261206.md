# Central económica ADMIN por módulos

## Alcance e inventario

Rama desde origin/desarrollo 29eaf7f8, con el avance conservado de PR #115 (37abc225). PR hacia desarrollo, sin integración automática. PC1 8089; 8088 y 8090 no se sustituyen. No backend, despliegue, cobros, SQL, reconstrucciones ni datos remotos de empresas.

Se reutilizan ADMIN_BUSINESS_MODULES (catálogo móvil/servidor), ZonasScreen, commercialDemo y commercialDemoStore, validación de planes/superficies, el editor RealisticContractSection, el almacén por propietario/empresa de modelos y contratos y el flujo transversal de Reservas. Zonas y Reglas conservan sus datos y cálculo anterior. Las nuevas modalidades NO usan sus multiplicadores.

GO Espacios se incorpora al registro central, preservando su acceso especial ya existente sin duplicarlo en Módulos empresariales. Las futuras altas en el registro aparecen en la central sin mantener otra lista. No se convierte la creación de una tarifa en habilitación comercial ni en prueba de que el módulo esté terminado.

## Funcionamiento

ADMIN → Zonas y tarifas → Módulos → módulo → Crear modalidad. Nombre, importe explícito en euros por unidad, unidad, periodicidad, activación y condiciones opcionales. Se admiten varias modalidades por módulo; importes vacíos quedan sin definir y no pueden activarse. Pago único, mensual, anual o consumo; superficie, establecimiento, usuario, operación, consumo u otra unidad nombrada. Los borradores no presuponen precios.

Las tarifas avanzadas de GO Espacios se editan únicamente en Configuración avanzada: tramos, pago inicial, mensual/anual, reconstrucción, almacenamiento, mantenimiento, actualizaciones y condiciones. Se conserva el editor y la validación originales. Los desgloses siguen siendo informativos; no se suman automáticamente.

Las tarifas antiguas por empresa y las modalidades históricas del documento comercial se importan de forma explícita, como inactivas y sin modificar sus originales. La importación es idempotente por origen. Los tramos incompatibles se rechazan con explicación para revisión, sin reemplazar ninguna tarifa. Las condiciones de contratos anteriores se conservan; las modalidades antiguas siguen consultables. El editor comercial histórico de GO Espacios ya no puede modificar planes fuera de esta central: además de retirar controles, el callback de escritura rechaza cambios de planes.

Empresa → Configuración → Plano → Modo realista 3D → Servicio lee las modalidades activas de la misma central local. El propietario consulta condiciones, selecciona cantidad y confirma SIN cargo. Se congela la modalidad, revisión, cantidad, periodicidad e importe. Actualizar/desactivar una tarifa no reescribe contratos confirmados. Las condiciones modificadas desde otra pantalla requieren actualizar antes de confirmar. Modelos, Recursos, Vista cliente y sus reservas siguen utilizando el motor existente.

## Persistencia y permisos reales en esta entrega

Extensión opcional moduleEconomics dentro del mismo documento comercial DEV local de versión 2, por identidad. No se crea otra base ni otro motor de cobro. Se conservan planes, contratos y consumo antiguos. Las lecturas alojadas heredadas no pueden borrar la extensión económica local. Guardados serializados, revisión optimista, lectura de verificación y rechazo de originales corruptos.

La escritura exige ADMIN propietario validado, vista ADMIN activa, identidad coincidente, aplicación DEV y componente vigente. La tienda comprueba nuevamente la capacidad durante la lectura y antes de escribir. Empresa recibe capacidad de lectura, nunca de administración, aunque la cuenta sea ADMIN. Sus contratos/modelos se guardan por propietario/empresa; cambiar empresa no copia contratos ni recursos. Las pruebas usan dos identidades y varias empresas. No se introduce ADMIN global como permiso del cliente.

## Filtro Nelson y dependencia remota

Esta fase no modifica la estructura constituida de Supabase: no hay migración ni aplicación de SQL. El catálogo funcional y las condiciones simuladas se preparan en la arquitectura existente. La configuración pública API de DEV se conserva por variable de entorno; no se incorporan URLs, IDs de infraestructura ni secretos al código.

**Pendiente de Nelson:** la autoridad global de tarifas GO y su distribución entre cuentas/dispositivos no están implementadas por este almacenamiento privado local. No se presentan las tarifas locales como catálogo remoto oficial. Hace falta definir un contrato servidor de administración y lectura pública limitada a ofertas activas, autorización por rol, historial/revisión y contratación empresarial. Antes de proponer SQL debe contrastarse si la configuración versionada existente puede reutilizarse; cualquier ampliación de tablas, funciones o RLS requiere autorización separada y migración autocontenida cronológica. No se solicita acceso a producción ni se habilitan cobros.

La contratación de esta entrega es simulada en DEV y no concede permisos comerciales remotos. Se conserva el límite actual de Modo realista a empresa de prueba autorizada y cuenta propietaria ADMIN en vista Empresa. Una cuenta propietaria ordinaria no queda habilitada por ocultar controles. El acceso público cliente y las empresas registradas siguen sujetos a su contrato servidor pendiente.

## Comprobación física pendiente

En PC1 8089: ADMIN → Zonas y tarifas. Alternar Zonas, Reglas y Módulos: las dos primeras mantienen contenido. Entrar en GO Compras y GO Espacios: modalidades independientes; al volver, sin duplicados. Crear una modalidad ficticia, cancelar otra sin guardarla, editar y desactivar/reactivar. En GO Espacios abrir Configuración avanzada bajo demanda y revisar los originales antes de importar.

Cambiar a Empresa y abrir Plano → Modo realista 3D → Servicio: solo consulta/confirmación simulada, sin edición de precios. Verificar condiciones e importe de la selección; cambiar de empresa y comprobar contrato independiente; cerrar/reabrir la app y comprobar conservación. Revisar Modelos, Recursos y Vista cliente sin iniciar reconstrucción. Validar fuentes, teclado y lateralidad en iPhone: las pruebas técnicas de render no sustituyen esa aprobación.

## Pruebas técnicas

54/54 pruebas dirigidas de central económica, Zonas/Reglas, registro ADMIN, contratación, modelos, correspondencias y reserva compartida; 17/17 salvaguardas. TypeScript de bibliotecas, móvil y API correcto. Persistencia probada con almacenamiento local simulado, sin llamar a servicios. Las pruebas incluyen dos cuentas, varias empresas, revocación durante lectura y callbacks antiguos, revisión concurrente, contratos congelados, importación idempotente y conservación frente a lecturas heredadas. No equivalen a sincronización remota ni validación física en iPhone.

## Actualización concurrente conservada

Durante la preparación de 8089, origin/desarrollo avanzó a 8ad5edb3 con PR #113 de PC2. El lanzador conservador rechazó la divergencia; se incorporó mediante merge, sin conflictos y sin modificar sus archivos ni aplicar su migración. Tras esa incorporación: TypeScript de bibliotecas/móvil correcto y 62 pruebas aprobadas (54 dirigidas anteriores, 5 de aislamiento empresarial y 3 del flujo de mesas). La prueba de mesas requiere --experimental-vm-modules; con ese mecanismo pasa sin cambios. No se toca el API desplegado ni el esquema DEV.

## Verificación de módulos diferidos

El panel comercial histórico pertenece a un bloque diferido y no aparece en el mapa inicial. Se conserva su ruta obligatoria: el verificador común admite deferredPaths explícitos, solicita el bloque desde el mismo Metro y compara su fuente exacta con Git. No omite rutas ni acepta HTTP 200 como evidencia suficiente. Rechaza código antiguo, rutas no autorizadas, mapas externos y bloques ausentes. 20/20 pruebas del sincronizador, incluidas cinco regresiones de esta verificación. No se crea otro sincronizador.
