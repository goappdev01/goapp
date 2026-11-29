# ADMIN GO — superficie útil completa, 29/11/2026

Base: `c6e0dc6766cfeefbf7f80795e59708e8338d0fe3`, MAIN que ya contiene la integración oficial de GO Espacios. Rama temporal: `codex/admin-full-surface-20261129`.

## Causa y corrección

`AdminModulesFrame` restaba 170 px al cuerpo del contenido en su disposición vertical (96 px en la compacta horizontal), y declaraba todo el viewport restante como obstáculo para los flotantes. Esa reserva creaba la franja inferior observada en iPhone.

Se elimina el padding del contenedor y la exclusión artificial. El contenido ocupa toda la altura del cuerpo, dentro del SafeAreaView administrativo existente. Atrás/Cerrar continúan en el host absoluto GoNavigationFloating y el mismo DraggableFAB, con iguales claves de persistencia, tamaños, acciones, lateralidad y adaptación a alturas reducidas. El host no participa en el flujo vertical y no intercepta las áreas externas a sus controles.

Un contexto de presentación comunica únicamente el padding final **del contenido desplazable**, calculado con el tamaño del grupo flotante. Listado y detalles añaden ese recorrido al final para elevar los últimos controles por encima del grupo, sin recortar su ventana ni crear un pie fijo. Evaluación ya dispone de 200 px de padding dentro de su ScrollView y no requiere cambios.

## Revisión del alcance compartido

El marco se utiliza en Módulos empresariales, incluyendo el acceso GO Espacios incorporado por PC1, y envuelve listado, detalles y evaluación. La corrección se hace en ese origen común. GoNavigationFloating ya es absoluto; los demás flotantes administrativos y la navegación de Finanzas tampoco necesitan una reserva fija nueva. No se altera su implementación compartida.

Se preservan las fichas compactas, colores, porcentajes, textos, evaluación, historial, permisos y la integración GO Espacios recibida de MAIN. No se cambia GoAdminDashboard, Landing, código de Espacios, contratos de API ni persistencia. El engranaje azul externo de Expo Go no interviene en el cálculo.

## Pruebas y entorno

- 33 pruebas dirigidas superadas; las comprobaciones del marco se actualizan para exigir altura íntegra, ausencia de reserva/obstáculos artificiales y padding solo dentro del scroll. Se comprueban tamaños móviles, ambas manos, posiciones seguras personalizadas, retorno por detalles/evaluación, catálogo, guardados idempotentes y permisos.
- TypeScript móvil completo superado y `git diff --check`.
- Vista web de regresión a 320/390/430 px, incluyendo texto ampliado. En 390 px se recuperan los 170 px antes reservados: tres fichas completas visibles y scroll por detrás de los controles. En el extremo del desplazamiento, la última ficha está enteramente por encima del grupo flotante. Es comprobación técnica del layout, no prueba física iPhone.
- El caché PC2 no tenía las dependencias de Three.js añadidas por GO Espacios al último MAIN. Se restauran únicamente `three@0.187.0`, `@types/three@0.187.0` y sus dependencias exactas de tipos, con integridad contrastada contra el lockfile. No se cambia package.json, lockfile ni código ajeno; no se ejecuta una instalación general. Los paquetes de ejecución de Three quedan en los cachés existentes de cada Metro.
- La verificación final de servido requiere manifiesto y JS iOS reales de 8088 y 8089, raíz correcta, cambios nuevos y URL de API autorizada. SHA remoto, resultado HTTP y evidencias de servido se entregan al propietario al terminar.

No se requieren migraciones, backups ni despliegue backend por esta corrección visual. No se modifican credenciales, configuración de API, PC1 o Tailscale. No se activa fábrica ni GO Tableros. Las pruebas utilizan fixtures locales, sin cuentas nuevas ni escrituras en producción.

## Comprobación física pendiente

Expo Go PC2: `exp://100.88.150.79:8088` o `exp://100.88.150.79:8089`, ADMIN → Módulos empresariales. Comprobar el uso de toda la altura, desplazamiento detrás de Atrás/Cerrar, acceso a los últimos botones al final del scroll, detalles, evaluación y lateralidad. No se declara validación física de iPhone.
