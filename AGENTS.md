# GO App: respuesta a las acciones

Toda acción interactiva de GO debe confirmar visualmente la pulsación de inmediato. Si tarda, el mismo control debe mostrar actividad desde el primer instante, impedir una segunda ejecución mientras siga pendiente y recuperar su estado al terminar. Los errores deben explicarse en el contexto de la acción y permitir un reintento seguro; nunca se debe comunicar éxito antes de confirmarlo.

En React Native, usar el componente común `artifacts/go-app-mobile/components/ui/GoPressable.tsx` para controles nuevos y para los que se adapten. Devolver la promesa desde `onPress` para que el componente pueda bloquear duplicados y mostrar actividad. Si la operación gestiona su propio estado, conectar ese estado a `busy` y conservar sus mensajes de error específicos. Mantener el efecto de pulsación sin cambiar las dimensiones ni la posición del botón.

Extender esta regla a otros módulos al intervenir en ellos, respetando sus flujos y el trabajo concurrente. La aplicación inicial en GO Espacios no autoriza cambios indiscriminados en los demás módulos.

# Ergonomía GO y TESO SYSTEM

Información arriba, acciones abajo y controles cerca del pulgar, respetando la lateralidad configurada. Formularios ajustados a su función: agrupar selectores compactos cuando haya anchura, conservar campos amplios para textos largos y permitir desplazamiento. Mantener la geometría circular del sistema orbital y una tipografía uniforme dentro de cada nivel. Los flotantes comunes mantienen Atrás encima de Cerrar en su lateral; desplazar el contenido si necesita separación, nunca cambiar automáticamente el lateral ni la posición personalizada.

Los flotantes ocupan únicamente una zona lateral semitransparente, nunca una franja horizontal de exclusión. Aprovechar el espacio inferior contiguo en ambos modos de lateralidad; no elevar todo el conjunto orbital para evitar un solapamiento periférico leve autorizado, siempre que el texto continúe legible y quede superficie suficiente para pulsar la órbita. Las fichas se desplazan por encima de los filtros inferiores, que deben seguir accesibles.

Los listados interactivos cortos se agrupan desde abajo, inmediatamente encima de sus controles, y crecen hacia arriba al añadir elementos. Mantener el título arriba y permitir desplazamiento cuando no quepan. No invertir los datos ni el criterio de ordenación para cambiar el origen visual del listado.

# Fidelidad espacial de GO Espacios

Se pueden estimar superficies incompletas, identificándolas como estimadas y sin atribuirles precisión métrica. No alterar la distribución observada, la posición u orientación del mobiliario, puertas ni ventanas. Vincular cualquier elemento modelado a evidencia visual localizada; si la ubicación no está comprobada, conservarla pendiente en vez de inventarla. Las versiones retiradas de la presentación se ocultan de forma recuperable: conservar sus originales, modelos, datos técnicos e incidencias y el acceso a la versión exacta desde una incidencia.

# Organización permanente de la fábrica — 03/12/2026

PC1 desarrolla los motores universales y las tarjetas transversales pendientes de V2-PROMPT PC1 y V2-PROMPT PC2 del tablero TESO SYSTEM. PC2 desarrolla restaurantes, supermercados y uñas; PC3 trabaja exclusivamente en GO Imprimir. Los sectores reutilizan los motores comunes: no crear otro catálogo, reservas, calendario, IA o estructura equivalente cuando ya exista uno compatible.

Antes de ejecutar una tarjeta, comprobar su estado real en Trello y GitHub, las dependencias, los componentes existentes y los trabajos concurrentes. Usar ramas independientes, pruebas dirigidas, publicación y PR; coordinar archivos compartidos y la integración sobre el MAIN vigente sin sobrescribir avances ajenos. Informar al cerrar cada tarjeta de su resultado funcional, pruebas, commit, PR, integración y bloqueos reales. Esta distribución no activa ejecutores automáticos ni autoriza gastos, cobros o despliegues adicionales.

GO Espacios queda cerrado temporalmente. Conservar su demo aprobada para Miguel, tag `go-espacios-demo-miguel-20261203` (commit `6465aa04`), sin nuevas mejoras visuales, reconstrucciones o consumos hasta autorización expresa. No iniciar todavía la modalidad técnica para constructoras. Mantener los accesos existentes de PC1 8088 y 8089 y proteger pilotos, reservas, datos privados y presupuestos de IA.

Conservar las 54 ramas de recuperación, los 743 archivos recuperados y todos los originales. El respaldo remoto privado pendiente no bloquea nuevas tarjetas: no publicar recursos privados en GitHub ni borrar copias locales antes de verificar íntegramente la copia privada remota. Véase [el procedimiento de organización y continuidad](docs/development/GO_FACTORY_RESPONSIBILITIES_20261203.md).
