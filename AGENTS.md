# GO App: respuesta a las acciones

Toda acción interactiva de GO debe confirmar visualmente la pulsación de inmediato. Si tarda, el mismo control debe mostrar actividad desde el primer instante, impedir una segunda ejecución mientras siga pendiente y recuperar su estado al terminar. Los errores deben explicarse en el contexto de la acción y permitir un reintento seguro; nunca se debe comunicar éxito antes de confirmarlo.

En React Native, usar el componente común `artifacts/go-app-mobile/components/ui/GoPressable.tsx` para controles nuevos y para los que se adapten. Devolver la promesa desde `onPress` para que el componente pueda bloquear duplicados y mostrar actividad. Si la operación gestiona su propio estado, conectar ese estado a `busy` y conservar sus mensajes de error específicos. Mantener el efecto de pulsación sin cambiar las dimensiones ni la posición del botón.

Extender esta regla a otros módulos al intervenir en ellos, respetando sus flujos y el trabajo concurrente. La aplicación inicial en GO Espacios no autoriza cambios indiscriminados en los demás módulos.
