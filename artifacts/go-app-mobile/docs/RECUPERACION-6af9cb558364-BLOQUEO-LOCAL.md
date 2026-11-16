# Recuperación: bloqueo local individual

Tarjeta de recuperación: `6af9cb5583641dc512c11e7f`.
Tarjeta original en COMPROBAR, según la instrucción recibida: `6af56e1c8624eb09259162bf`.
Operación original: `GO-Puente-Codex:0e27d0ae431540008bacddf7ae0ece80`.

## Evidencia disponible

- El worktree asignado estaba limpio antes de esta revisión. No se ha modificado código de producto ni aplicado un parche antiguo.
- `HEAD` y la referencia local `origin/main` coinciden en `dd6f1e375e3aaf08b35eba8fbe384f7cc76ba771`. Esta comparación no acredita el estado remoto actual ni una publicación de esta recuperación.
- La rama original `codex/factory-a4-6af56e1c8624-1-db3a81` apunta a `6fed249c89bf827fd3222e29d850f42e2c729064`. Su reflog solo registra su creación desde `FETCH_HEAD`; no contiene un commit de implementación recuperable del intento.
- La consulta de referencias y mensajes de commits por los identificadores de tarjeta/operación no localizó un checkpoint identificado. Tampoco apareció una entrada de stash identificada con ellos. Esto no demuestra la ausencia de cambios sin commit en el worktree original.
- El worktree original registrado está fuera de la carpeta asignada. No se ha accedido a sus archivos ni a los del puente o coordinador.
- En la carpeta asignada no se localizó un checkpoint/parche del intento, una copia de la instrucción y sus cuatro comentarios, ni evidencia específica PNPM/etapas A–D. No se han examinado logs ajenos para suplirlos.
- El archivo del asistente de ocho pasos `components/empresa/EmpresaConfigScreen.tsx` no cambia entre la rama original y la base asignada. Conserva `contextNavigation` tanto en la selección de actividad como en el contenido común de los ocho pasos (`config-context-management`). `components/empresa/EmpresaPanel.tsx` sí ha cambiado desde aquella base y sigue pasando ese control al asistente.
- No se puede determinar qué implementación parcial se conservó, qué ampliaciones incluía, el nombre externo exacto solicitado o el texto redundante exacto sin recuperar la evidencia original.

## Dependencias y pruebas locales

TypeScript raíz 5.9.3, TypeScript móvil 6.0.3 y Expo 58.0.19 son legibles. También se comprobó la lectura del compilador, de `expo/tsconfig.base.json` y de `expo/bin/cli`. No se inició PNPM, no se descargaron paquetes y no se modificaron lockfile, cachés, node_modules ni permisos.

Desde la raíz asignada:

```text
node artifacts/go-app-mobile/node_modules/typescript/bin/tsc --project artifacts/go-app-mobile/tsconfig.json --noEmit --incremental false
```

Resultado: salida 0, sin diagnósticos.

Desde `artifacts/go-app-mobile`:

```text
node --test tests/business-form.test.mjs tests/business-access.test.mjs
```

Resultado: salida 1; 31 casos, 30 correctos y 1 fallido. Falló `company DEMO does not present subscription, renewal or numeric mocks as actual data`, en `tests/business-form.test.mjs:104`. La extracción de `hero` devuelve una cadena vacía y falla la aserción que busca `MOCK_EMPRESA.proximaRenovacion`. Los delimitadores de esa extracción y esa referencia ya no aparecen en el panel actual. El fallo se observó antes de cualquier modificación de producto; no se ha reparado una comprobación ajena a la recuperación. Los casos ejecutados de acceso, contactos, GPS, navegación y guardado pasaron; no acreditan la aceptación del parche pendiente.

## Acción puntual necesaria

El coordinador debe depositar dentro de esta carpeta el checkpoint o parche verificable conservado, la instrucción y los cuatro comentarios originales, y la evidencia técnica específica PNPM/etapas A–D, sin datos personales ni secretos. Debe incluir la base del parche para poder compararlo con la base actual antes de aplicarlo. No se solicita acceso general a otras carpetas ni a credenciales.

Hasta entonces no es seguro recuperar o completar el trabajo sin rehacerlo o perder ampliaciones. Se preservan los avances originales y se documenta este conflicto individual, sin actuaciones sobre otras tarjetas ni sobre la fábrica.

## Entrega pendiente

No se ha recuperado implementación verificable ni generado un parche de producto. No se han hecho commits, push, despliegues, cambios de servicios o escrituras en Trello. Las fases de publicación, Metro y gestión de tarjetas corresponden al coordinador tras su revisión. No hay validación física de iPhone realizada ni una guía del cambio recuperado hasta disponer de ese cambio y de su alcance exacto.
