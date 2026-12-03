# Corrección transversal GO IA y empresas — PC2, 03/12/2026

Base estable: 85fc3bb2f5eac50af5b1dc524ad7b90b6bdb763b (PR #69). Se conservan el checkpoint 1fe94973929c0f03a770cf15a53fbd198bcf1175, el editor transaccional, los pilotos y las preferencias existentes.

## Causas comprobadas

1. **Importador:** PR #69 unificó las entradas por sector, pero conservó un acceso rectangular y un formulario adicional. Se reutiliza ahora GoAiIdentity y el chat/compositor/navegación de BookingAssistantScreen. El adaptador de catálogo no crea otra conversación ni otro proveedor.
2. **Recorridos antiguos:** se eliminaron los lectores clásicos del componente móvil. Los endpoints heredados de catálogo responden 410 CATALOG_READER_RETIRED, después de comprobar autorización, sin OCR ni interpretación alternativa. Los lectores de documentos compartidos de otros módulos se conservan.
3. **Edición de empresas:** el panel enviaba startAtSteps solo para DEMO desde 1cb3fe5. Las empresas verificadas entraban en el selector y compartían una clave de montaje genérica. La edición recupera ahora los pasos guardados y usa la identidad del establecimiento como clave. La creación explícita mantiene el selector. El primer Atrás sale de la edición; el cambio de actividad continúa siendo una acción expresa.
4. **Disponibilidad real:** la base central tiene el presupuesto habilitado, límite acumulado de 4.000.000 microUSD, 41.825 cargados y 100.000 de margen. El control instalado exige simultáneamente ADMIN y pertenencia a su lista nominal; esta lista contiene una cuenta y no incluye al empresario de prueba. Esto impide la importación desde esa cuenta aunque haya presupuesto. No se convierte al empresario en ADMIN ni se elude el control.
5. **Datos cuestionados:** «Diseño Nail Art» y «Pedrería» existen como dos productos centrales del negocio de prueba. No tienen marca de fixture en los metadatos consultados y no aparecen en las plantillas actuales ni en los documentos ADMIN revisados. Esos datos no permiten acreditar quién los creó; se conservan íntegros.

## Comportamiento

El círculo dorado abre GO IA en el contexto del establecimiento. Cámara, galería, PDF, enlace y escritura son fuentes de la misma interpretación. Los adjuntos aceptados se interpretan automáticamente; enviar texto/enlace autoriza ese envío. Hay un aviso breve y privacidad ampliable antes de aportar contenido.

Se conserva la revisión completa, corrección, selección, precios ausentes pendientes, duración obligatoria solo en servicios, confirmación final, identidades, guardado transaccional y prevención de duplicados. Cerrar o cambiar de empresa invalida resultados tardíos y libera el flujo de cámara existente.

La escucha usa el adaptador nativo existente únicamente cuando está disponible. Windows con Expo Go no incorpora el módulo nativo de reconocimiento directo; el texto y el dictado del teclado siguen disponibles. No se simula voz ni se activa audio de pago.

## Acceso nominal: propuesta pendiente de autorización

artifacts/api-server/supabase/drafts/catalog_ai_named_test_access_v1.sql es una **propuesta**, no una migración aplicada.

Probada en PostgreSQL efímero: permite a una cuenta existente, confirmada y titular de una empresa verificada usar exclusivamente status, reserve y settle, siempre con el secreto de servidor y la lista nominal. Las operaciones de propuestas/reservas siguen exigiendo ADMIN, sus permisos propios y los interruptores existentes. No cambia el límite de 4 USD, el secreto, los cargos, RLS ni roles.

Activación, solo tras autorización específica:

1. Comprobar MAIN, función instalada y lista nominal; conservar su preimagen específica de forma privada y recuperable.
2. Seleccionar explícitamente la cuenta empresarial de prueba mediante SET LOCAL go.catalog_ai_test_user dentro de una transacción. No habilitar otros usuarios ni actividades masivamente.
3. Aplicar mediante migración versionada revisada y registrar su versión. Comprobar que el cambio de la función coincide exactamente con la condición esperada; abortar si otro agente la ha modificado.
4. Verificar con una sesión auténtica del empresario el endpoint de capacidades, sin inferir. Comprobar denegación de terceros, presupuesto, ADMIN inalterado y reservas IA deshabilitadas.
5. La interpretación real y su consumo los valida el propietario desde el iPhone dentro del presupuesto autorizado.

Recuperación: restaurar la preimagen específica solo si no han intervenido cambios posteriores, o retirar exclusivamente la autorización nominal añadida. Nunca restablecer toda la base ni sobrescribir una lista modificada concurrentemente.

## Evidencias técnicas y límites

- Ciclos React y componentes reales del asistente: edición directa en Restaurantes, Peluquería, Uñas, Clínica y Hotel; creación por actividad conservada; cambio de empresa y sesión con revalidación y guardado anterior.
- Chat común: modo embebido sin segundo modal, compositor/enlace, bloqueo durante procesamiento, navegación lateral, teclado, interrupción y ausencia de despacho de reservas.
- Fuentes y revisión con transporte aislado: imagen/PDF automático, enlace/texto por envío, consentimiento, una petición, cierre, Strict Mode, campos ausentes, orden y duplicados.
- API: distinción entre cuenta no autorizada, límite, servicio desactivado y conexión fallida, sin datos técnicos privados. Rutas heredadas retiradas, autorización e importación mediante el adaptador único.
- PostgreSQL efímero para la propuesta nominal y regresiones transaccionales del catálogo. No son pruebas en empresas reales.
- TypeScript, revisión del diff y salvaguardas. No se realizan inferencias de pago ni cambios sobre empresas, productos o reservas centrales.

Antes de publicar esta corrección ambos Metros de PC2 sirven 85fc3bb. El equipo de PC1 figura conectado a la red existente, pero 8088 y 8089 no responden desde PC2: su SHA queda sin verificar; no se modifican procesos, red ni checkout de PC1.

## Validación física pendiente

1. Recargar PC2 8088/8089 y comprobar el SHA cargado.
2. Empresa → seleccionar un negocio existente → Configuración: debe recuperar directamente sus pasos sin preguntar sector. Cambiar entre dos establecimientos y comprobar nombres y datos.
3. Crear negocio por actividad: debe conservar el selector inicial y no sustituir negocios previos.
4. En Servicios/catálogo pulsar la cara dorada GO IA: comprobar el chat habitual, fuentes e información breve de privacidad.
5. Tras autorizar y aplicar el ajuste nominal, probar captura, galería, PDF, enlace y texto; revisar, corregir, confirmar, salir y recuperar. Sin ese ajuste, la cuenta debe informar que necesita autorización; no se declara resuelta la interpretación real.
6. Repetir apertura/cancelación de cámara y comprobar teclado, orientación, lateralidad y fotos existentes.

No se declara finalizada la misión ni validado el flujo de importación del empresario hasta completar el acceso autorizado y la prueba real en iPhone. No se inicia otra misión.
