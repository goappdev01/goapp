# GO Espacios — #889 — captura guiada simplificada

Fecha: 06/12/2026. Ejecución expresamente reanudada por el propietario; no reactiva fábrica ni reconstrucciones.

## Base, alcance y coordinación

- Base contrastada: `origin/desarrollo` `0edf88ba1d815fb7c10ee67d89ce35d73338a8e6`.
- `git merge-base --is-ancestor 8665beba origin/desarrollo`: 0. Se conservan los avances históricos de captura.
- Rama aislada: `codex/pc2-spaces-capture-889-20261206`.
- PC3 confirmó que no tiene cambios pendientes en `GuidedRoomCapture.tsx` ni `app.json`. No se ha operado sobre PC1.
- Filtro Nelson: **no modifica estructura de base de datos**, rutas de API, permisos de acceso a espacios ni contratos de reconstrucción. No requiere migración ni despliegue backend.
- No se cambia la demo Miguel, los vídeos/modelos/incidencias, los Metros activos, MAIN ni producción.

## Diferencia con lo ya publicado

La pantalla anterior permitía explícitamente grabar en vertical, utilizaba una cápsula «INICIAR GUÍA» y mostraba explicaciones, contadores y leyendas técnicas sobre la cámara. No se ha reconstruido el motor.

- Inicio con el texto aprobado, icono de giro del móvil y «Déjate guiar».
- Acción circular de 128 puntos, 108 en horizontal, al lado configurado del pulgar; contenido desplazable para texto grande.
- Cámara a pantalla completa, anillo compacto con evidencia real y mensajes breves. Detalles de colores, límites, sensores y reconstrucción accesibles mediante Información antes de grabar y después de terminar.
- Inicio de grabación condicionado a horizontal, revalidado tras remontar la cámara nativa. iOS reutiliza el evento físico de orientación de Expo Camera, también con bloqueo de giro; Android utiliza la rotación real de ventana del sistema. El comportamiento físico con los ajustes particulares del dispositivo está pendiente de prueba.
- Si vuelve a vertical durante la toma, aviso «Gira el móvil»; no descarta ni detiene el original. No se aceptan nuevas comprobaciones de vista como estables mientras esté vertical.
- La denegación o ausencia del sensor conserva una guía manual, sin lecturas inventadas. La autorización previa se reutiliza; no se insiste cuando el sistema impide preguntar de nuevo.
- Permisos solo al iniciar, bloqueo de doble pulsación y descarte de resultados de permisos que llegan después del cierre.
- Se mantiene la copia privada del vídeo y su revisión antes de subir, la recuperación, la evidencia y la autorización previa a reconstrucciones. No se han alterado esos motores.
- `expo-sensors` ya estaba instalado. Se configura únicamente su texto de privacidad de movimiento para una futura compilación propia, sin instalar dependencias ni solicitar HealthKit/actividad deportiva.

## Evidencia técnica

- **85/85 pruebas dirigidas**: ciclo montado de la pantalla con hardware aislado, permisos, pulsaciones duplicadas, cierre durante permiso, orientación, carrera de montaje de cámara, giro durante toma, guardado fallido y original conservado; motores de evidencia, revisión, recuperación y cierre común.
- Matriz automatizada: 320×568, 390×844, 844×390 y 768×1024, diestro y zurdo. Verifica círculo, lateralidad y márgenes; no acredita medidas físicas nativas.
- El plugin real instalado de Expo genera `NSMotionUsageDescription` con: «GO necesita detectar el movimiento de tu móvil para guiarte durante la grabación». La prueba no genera binarios ni solicita datos de salud.
- Inventario común: **131 ventanas, 0 infracciones**; regresiones de cierre incluidas en las 85 pruebas. Sin reconocedores nuevos.
- Vista de diseño del componente real mediante React Native Web a 320/390 y horizontal, con cámara/sensores aislados. No constituye prueba de cámara, sensores, Expo Go ni iPhone.
- TypeScript móvil completo: se reutilizan dependencias instaladas. Su enlace de `api-zod` contenía declaraciones antiguas de recogida; la comprobación usa una configuración temporal ignorada que apunta a declaraciones compiladas cuyo código fuente es idéntico al de esta base (`git diff --no-index` sin diferencias). No cambia contratos, dependencias, configuración versionada ni omite componentes del chequeo.
- `git diff --check` y auditoría común de ventanas antes de publicar.

Comando de pruebas, desde `artifacts/go-app-mobile`:

```powershell
node --experimental-strip-types --experimental-vm-modules --test tests/capture-guide-lifecycle.test.mjs tests/capture-guide-screen.test.mjs tests/capture-guide-core.test.mjs tests/capture-guide-session.test.mjs tests/capture-guide-review.test.mjs tests/video-capture-review.test.mjs tests/capture-original-preservation.test.mjs tests/capture-video-capacity.test.mjs tests/space-capture-orbit.test.mjs tests/local-capture-recovery.test.mjs tests/native-capture-adapter.test.mjs tests/native-capture-guide-evidence.test.mjs tests/native-capture-plugin.test.mjs tests/screen-close-area.test.mjs tests/screen-close-event-contract.test.mjs tests/screen-close-universal.test.mjs
```

## Activación y comprobación física pendiente

Entrega mediante PR únicamente a `desarrollo`. No se ha fusionado ni sustituido la versión de ningún Metro para esta intervención. Antes de llevar la rama a un puerto, coordinar su asignación con su propietario y conservar la referencia actual; no desplazar la demo Miguel ni las otras misiones.

En el puerto que se asigne a esta revisión:

1. Entrar con acceso autorizado a GO Espacios → espacio de prueba → captura → captura guiada. No usar la demo Miguel para una reconstrucción.
2. Ver el texto breve e icono. Pulsar Iniciar guía: comprobar permisos nativos solo aquí. En vertical, grabación inhabilitada; girar a horizontal y comprobar habilitación.
3. Grabar, caminar suavemente y observar flechas/señales reales. Volver un instante a vertical: aviso breve y toma conservada. Regresar a horizontal y terminar.
4. Confirmar guardado real en la lista existente, sin lanzar reconstrucciones. Cerrar y volver a entrar, comprobar acceso a lo guardado según el motor existente.
5. Probar denegación de movimiento: guía manual, sin inventar estabilidad, cobertura o precisión. Verificar lateralidad, tamaños de texto y controles en horizontal.

Expo Go usa su propio texto nativo de permiso. El título del sistema lo controla Apple. El nuevo texto español solo puede comprobarse en una compilación nativa propia autorizada, que no se ha encargado ni pagado.

No se declara validación física. No se ha consumido API de pago ni iniciado una reconstrucción. Si se detecta regresión, retirar esta revisión del puerto de prueba o revertir exclusivamente su commit mediante el flujo de desarrollo; no resetear historiales ni eliminar capturas.

## Referencias oficiales contrastadas el 06/12/2026

- [Expo SDK 58 — DeviceMotion](https://docs.expo.dev/versions/v58.0.0/sdk/devicemotion/): disponibilidad, permisos y `motionPermission` del plugin; cambios nativos requieren nuevo binario.
- [Expo SDK 58 — Camera](https://docs.expo.dev/versions/v58.0.0/sdk/camera/): orientación física iOS con `responsiveOrientationWhenOrientationLocked` y `onResponsiveOrientationChanged`.
