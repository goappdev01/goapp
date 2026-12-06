# GO Calculadora #899

El satélite de la Landing abre el módulo de cálculo de GO en iOS y Android.
La calculadora conserva el fondo oscuro y las posiciones del teclado numérico.
AC borra la operación. El borrado de la última cifra queda en la parte
inferior, al alcance del pulgar configurado. El panel se apoya abajo y admite
desplazamiento si el teclado del sistema, el tamaño de letra o la altura
reducen el espacio disponible.

GO dorado reutiliza `GoAiIdentity`. Comparte la zona de controles con los
flotantes de GO, con Atrás encima de Cerrar y las dos lateralidades reflejadas.
Cada tecla llama una vez al clic corto compartido si la preferencia del
dispositivo permite la háptica. La intensidad efectiva depende del sistema y
del hardware.

## Voz y cálculo

En la vista ADMIN autorizada, tocar GO comprueba la membresía vigente antes de
pedir permiso y usar el reconocedor local ya compilado. La transcripción final
se interpreta en español con un conjunto acotado de operaciones. El mismo motor
determinista que usa el teclado calcula el resultado. Una operación dudosa
ofrece opciones legibles antes de cambiar el valor. El resultado queda en
pantalla para continuar por teclado o mediante una petición como «Multiplica
el resultado por dos». El recorrido de cálculo no añade inferencias, backend,
migraciones ni almacenamiento de audio.

Mantener pulsado GO permite volver al asistente general desde ADMIN. En las
demás vistas, GO conserva su acceso anterior al asistente y la calculadora
conserva el teclado. Expo Go SDK 58 carece del módulo de reconocimiento
directo. En ADMIN, tocar GO enfoca el campo y explica cómo escribir o usar
el dictado del teclado si está disponible. Este dictado lo gestiona el sistema
y no equivale al reconocimiento local iniciado desde GO.

## Comprobación pendiente en dispositivo

En un iPhone autorizado con el perfil interno `voice-ios-dev` de #919 y sus
variables de entorno DEV verificadas, usar una cuenta ADMIN sintética. Verificar
el SHA servido antes de aprobar el recorrido. Comprobar permiso concedido y
denegado, luego pronunciar estas tres operaciones y contrastar el resultado.

| Operación | Resultado |
| --- | --- |
| ¿Cuánto es el 21 % de 350 euros? | 73,5 |
| Suma 125, 87 y 43. | 255 |
| Divide 250 euros entre seis personas. | 41,6666666667 |

Decir «Divide 250 y 6» debe presentar alternativas sin sustituir el valor.
Después de confirmar, volver a operar con el resultado. Comprobar el clic
con la vibración activa y desactivada, AC, borrado unitario, Atrás, Cerrar,
VoiceOver, texto ampliado y el alcance en ambas lateralidades. Repetir la
apertura en Expo Go para confirmar el mensaje y el teclado manual. La
exportación de JavaScript y las pruebas sintéticas se registran aparte del
reconocimiento y la ergonomía física.

## Evidencia local

Pasaron TypeScript móvil, 62 pruebas dirigidas y 17 de salvaguardas. La
exportación JavaScript iOS del perfil de voz con variables sintéticas incluyó
las fuentes exactas de Landing, calculadora, reconocimiento, háptica e
identidad GO. Huella SHA-256 del paquete local
`6e328dd8492042dd21b0a8ca95f1b6ac971ee1205d6b0b5ae901d1206cd9933e`.
