# Modelos fotográficos grandes: preparación local y comprobación

La geometría, fotografías y vídeos privados se conservan fuera del repositorio. Los
candidatos se preparan en una carpeta independiente y no se incorporan al catálogo
hasta comprobar su hash, carga en el visor y selección de superficies. Nunca se
sobrescribe un modelo anterior ni se trasladan sus incidencias automáticamente.

## Archivos OBJ mayores que el límite de texto de Node

`package-salon-texture-reference.mjs` calcula el SHA-256 y recorre el OBJ mediante
streams. Leer un OBJ completo con `readFile(..., 'utf8')` puede provocar
`RangeError: Invalid string length` aunque exista memoria libre. Aumentar el heap
no elimina ese límite. La lectura por líneas conserva valores, orden y hash del
archivo original; no requiere repetir la reconstrucción ni el texturizado.

## Compresión sin simplificar superficies

El empaquetado mantiene la cuantización de almacenamiento de 16 bits existente y
registra su error en unidades del modelo, sin atribuirle precisión métrica.
Cuando hace falta, utiliza el decodificador Meshopt incluido en Three del visor.

Si la compresión inicial supera el límite local, se puede reordenar el
almacenamiento de vértices y triángulos. La operación comprueba una biyección de
vértices, todos sus atributos y el multiconjunto exacto de triángulos orientados,
incluyendo duplicados y costuras UV. No simplifica ni elimina triángulos, cambia
fotografías o transforma coordenadas. El posterior ciclo codificar/decodificar
comprueba de nuevo los buffers almacenados, las texturas y las matrices.

Los triángulos del OBJ marcados explícitamente por OpenMVS como carentes de
fotografía no se presentan como superficies inspeccionables. El OBJ de
referencia se conserva completo y el manifiesto diferencia ambas cantidades.

## Versiones y validación

`Visitar espacio` reutiliza el selector de versiones existente cuando hay más de
una reconstrucción. No sustituye silenciosamente la versión elegida. Las
incidencias siguen vinculadas a su versión y volver a ellas recupera esa versión.

Antes de ofrecer un candidato:

1. Verificar hash, carga en el visor real y raycasts sobre su geometría.
2. Comparar vistas equivalentes con el modelo anterior. No confundir un cambio de
   cámaras o calibración con una mejora de cobertura.
3. Conservar evidencia de huecos y artefactos. Más triángulos o una carga correcta
   no acreditan calidad comercial ni precisión de 15 cm.
4. Verificar la experiencia física en el teléfono por separado.

Pruebas dirigidas:

```powershell
node --test artifacts/api-server/scripts/space-model-meshopt.test.mjs
```

Desde `artifacts/go-app-mobile`:

```powershell
node --experimental-strip-types --test tests/space-workspace.test.mjs tests/space-workspace-lifecycle.test.mjs
node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
```

La preparación, compresión y revisión local no solicitan reconstrucciones a
proveedores ni requieren créditos externos. No publicar los activos privados en
Git ni convertir un candidato parcial en evidencia de una estancia completa.
