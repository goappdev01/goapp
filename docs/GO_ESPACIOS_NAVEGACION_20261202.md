# GO Espacios: reorganización por espacio activo

## Antes de editar

Checkpoint recuperable: `26effd41e35e4c02fcffb6bad9ee4a5a1c115e21`, rama local `codex/checkpoint-space-navigation-20261202`. Worktree limpio. Metro 8089: PID 5788, checkout `go-espacios-demo`. Se conserva íntegro el modelo SALÓN `d9071763-dbb9-43e1-8800-bce0522e89ce` y todos los originales privados fuera de Git.

## Flujo actual auditado

- Landing genérico → Espacios → Mis espacios → Capturar → seleccionar espacio.
- Landing → Planos → Espacios realistas → seleccionar → modelo.
- Vídeos dentro de Capturar; Ver invoca Compartir.
- El panel recarga y selecciona el primer espacio al abrirse. Atrás cierra el panel sin distinguir biblioteca, selector y visor.
- Fotografías y documentos del Landing pertenecen a la vivienda ilustrativa, no al espacio privado seleccionado.

## Flujo propuesto

- Entrada → recuperar último espacio de la cuenta, revalidado contra catálogo autorizado; sin selección válida → Mis espacios.
- Cabecera persistente con nombre y Cambiar espacio. Órbita del espacio: Visitar, Capturar, Vídeos, Planos, Incidencias, Fotografías, Documentos, Calendario y avisos. Gestión secundaria conserva tarifas/plantillas y vivienda ilustrativa identificada.
- Capturar: guía, cámara, importar, vídeos, reconstrucción con autorización específica existente. No selector/alta redundantes.
- Vídeos → reproductor interno → Atrás → misma biblioteca. Compartir separado.
- Visitar abre versión elegida; sin preferencia y con varias versiones solicita elección. No reemplaza una elección por una versión experimental. Incidencias recuperan exclusivamente su versión.
- Historial por pantalla; Atrás deshace un nivel, Cerrar sale con protección del borrador. Lateralidad y controles comunes permanecen intactos.
- Planos/documentos/fotos privados reutilizan los endpoints y almacenamiento existentes del ID activo. No se asigna a un espacio real el plano ilustrativo de 88 m².

## Límites de esta intervención

Solo rama aislada/PC1 8089. Checkpoints GitHub autorizados; no MAIN, 8088, despliegues, migraciones, llamadas de reconstrucción ni gastos. La calidad del modelo y la calibración métrica siguen pendientes; la reorganización no altera geometría ni anclajes.

## Validación por etapas

1. Contexto de cuenta, selección persistente, historial y elección de versión.
2. Órbitas, entradas directas, reproductor y biblioteca, archivos privados, incidencias existentes.
3. Tipos/pruebas dirigidas, geometría móvil, bundle iOS efectivo, checkpoint publicado. Validación física por propietario pendiente.

## Pulsaciones previstas desde la órbita activa

Vídeos: 1 (antes al menos 3). Visitar: 1 con versión elegida (antes al menos 3). Capturar: 1 sin volver a elegir espacio. Cambiar espacio: 2. La primera elección de versión entre varias requiere una selección explícita adicional.
