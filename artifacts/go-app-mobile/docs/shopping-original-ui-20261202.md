# Compras: recuperación de la interfaz aprobada · 2/12/2026

Referencia anterior a la regresión: 5fd7d2eeda64a9517eddfe63a971d4c5b5966867. La última modificación anterior de GoShoppingNote.tsx era 4b762fe (conexión contextual de GO), sobre el catálogo y diseño publicados en noviembre. El cambio 215214d5 conservaba las órbitas, pero excluía el documento mediante !recovery y mostraba un ScrollView técnico a pantalla completa. Su prueba afirmaba erróneamente que las órbitas debían desaparecer durante el conflicto.

La corrección retira esa exclusión. Las lecturas autenticadas pueden mostrar las listas conservadas y una proyección no persistida de cambios independientes. No se crea una lista vacía ni se escribe esa proyección. Los guardados siguen utilizando la sincronización, validación de cuenta, control de revisión y confirmación remota originales. Una cantidad incompatible requiere revisión antes de guardar; no se suma ni se elige arbitrariamente.

La ventana Revisar cambios se abre voluntariamente desde el nombre de lista, Más o Mis listas. Volver conserva la pantalla, la selección y ambas copias. Confirmar no cambia la navegación original. Se muestran únicamente nombres y valores comprensibles, sin propiedades internas ni JSON. Las copias completas siguen accesibles por la acción explícita Compartir copias conservadas.

createdAt se concilia conservando la creación más antigua; updatedAt y catalogStamp conservan la marca más reciente. No deciden cantidades, eliminación, selección ni precios. Los originales completos se archivan y verifican antes de escribir, incluidos estos metadatos. Cambios posteriores a la revisión invalidan la confirmación.

No se modifican estilos del diseño aprobado, geometría, catálogo, imágenes, categorías, IDs, gestos, preferencias ni otros módulos. Una corrección interna no autoriza sustituir o rediseñar interfaces aprobadas.

Las pruebas usan dos almacenamientos aislados persistidos en disco y un servidor simulado con revisiones: verifican conservación, reinicio, conflicto real, lectura sin escritura, guardados protegidos, rechazo de identidad ajena y navegación del componente real. No acreditan resolución de las cantidades reales del iPhone/tablet ni QA táctil. No se ha extraído ni cambiado su almacenamiento desde PC2. Sin migraciones ni llamadas de IA.

Comprobación del propietario: recargar 8088; abrir Compras y comprobar las siete órbitas y los satélites; entrar en una categoría y Lista/Mis listas. Si hay un conflicto real, pulsar Revisar cambios, volver sin guardar y comprobar que la interfaz permanece. Elegir los valores correctos y confirmar solo tras revisarlos. Cerrar y volver a entrar desde iPhone y tablet; verificar cantidades, favoritos y listas. La aceptación física sigue pendiente del propietario.

Validación técnica: 144 casos automatizados de Compras y acceso desde Landing, sin fallos; TypeScript móvil y git diff --check correctos. Comparación exacta de estilos y siete componentes/contratos de geometría, imágenes y catálogo contra 5fd7d2e: sin diferencias. La revisión específica de conflicto y geometría (20 casos incluidos en los 144) volvió a pasar después del ajuste de una línea del encabezado.
