> Revisión actual: [Qwen como agente, 26/11](AGENTE_QWEN_2026-11-26.md). El cliente PC utiliza interpretación del modelo antes del parser anterior.

# EMMA PC — chat fluido y respuestas contextuales

Actualización del 25 de noviembre de 2026. Esta revisión sustituye la presentación automática de formularios y menús por cada acción.

## Experiencia actual

Las acciones se solicitan y completan desde el cuadro de mensajes. EMMA pregunta por el dato que falta, aprovecha los datos adicionales que el usuario da en una respuesta y prepara la operación con los adaptadores del catálogo. Las confirmaciones, rechazos, correcciones y ofertas para aprender expresiones también se contestan escribiendo. Los resultados se presentan como texto; los registros antiguos del historial ya no vuelven a mostrar los formularios automáticos anteriores.

Por ejemplo: «crea una tarea» → «¿Qué tarea querés crear?» → «Investigar estrellas» → «¿Para cuándo?» → «mañana a las 19:00» → resumen → «Confirmar». No se crea la tarea antes de confirmar. El ejemplo es ilustrativo: el usuario elige su tarea, fechas y valores.

Habilidades, Documentos, Configuración y el editor visual conservan sus accesos explícitos cuando se necesitan. No se abren automáticamente formularios por cada paso de una tarea o compra. El panel del tour conserva las instrucciones y sugerencias editables, mientras la interacción real ocurre en el chat.

## Interpretación de respuestas

La interpretación tiene dos contextos diferentes: identificar la habilidad solicitada e interpretar una respuesta a una acción que ya está en curso. Para este último, Qwen recibe el identificador y descripción de la acción, el campo esperado y los valores ya aportados; para un borrador existente, recibe su identificador, resumen, etapa y campos que faltan.

Cuando una regla local no interpreta un importe, identificador, unidad, fecha, hora o corrección de borrador, se consulta el mismo Qwen local. El modelo solo propone un dato o una decisión dentro de ese contexto; no cambia de habilidad ni ejecuta una acción. Se rechazan respuestas fuera del esquema, comandos y valores incompatibles con el campo. Si no puede interpretar, EMMA vuelve a preguntar en texto.

EMMA muestra la propuesta: «entendí 100.50 como monto, ¿es correcto?». Al responder sí, se aplica el valor al campo y se continúa. No se vuelve a pedir el mismo dato. Al responder no, se descarta la interpretación. «Cancelar» abandona la acción o el borrador. La confirmación de un dato no se confunde con la confirmación final de una operación que guarda datos. Para corregir borradores, se verifica que siga pendiente el mismo identificador antes de aplicar la interpretación.

Las respuestas con valores concretos no se guardan como reglas generales. El aprendizaje de expresiones de habilidades sigue siendo opcional y confirmado, ahora también por mensajes: tras una acción aclarada, EMMA ofrece recordarla; solo una respuesta afirmativa guarda la asociación en SQLite.

## Datos y compatibilidad

La interfaz de PC envía `conversation: true` en las solicitudes del chat. Los clientes que usan el contrato anterior siguen recibiendo las respuestas estructuradas anteriores; no se trasladaron cambios a Android. El modo conversacional usa los mismos adaptadores, validaciones, gestores de borradores y bases de datos. El modo demostración sigue aislado.

El perfil se actualiza combinando los campos declarados con los que ya existían. La rutina y las prioridades agregan los datos confirmados a los registros existentes, sin sustituirlos por ejemplos. Las validaciones existentes rechazan horarios incompatibles y datos inválidos antes de guardar.

## Matriz de verificación

| Funcionalidad | Resultado |
| --- | --- |
| Crear, listar y completar tareas por mensajes | Probado por HTTP y en navegador; cancelación conserva datos |
| Fecha y hora en una sola respuesta | Probado; se evita preguntar de nuevo por los valores dados |
| Importe interpretado por Qwen y aplicado al confirmar | Probado con simulación y con Qwen real |
| Interpretar una fecha como respuesta al campo esperado | Probado por HTTP con modelo simulado |
| Corrección de borrador interpretada sin guardar antes de confirmar | Probado por HTTP; se conserva el identificador |
| Rechazo y cancelación de interpretaciones | Probado; sin gastos ni tareas creados por el rechazo |
| Perfil, rutina y prioridades por texto | Probado; registros anteriores conservados |
| Supermercado por mensajes y bloqueo de gasto vacío | Probado; resultados sin controles por producto |
| Aprendizaje de una expresión con sí/no en el chat | Probado; sigue exigiendo confirmación explícita |
| Historial antiguo sin formularios de habilidades | Implementado mediante presentación textual; no se borran registros |
| Tour durante una conversación de otra habilidad | Probado en navegador; sin avances ajenos al paso esperado |
| Escritorio y móvil | Revisión de interfaz; sin desborde horizontal ni errores JavaScript |
| Android | Pendiente de traslado; no modificado |

Resultado de la batería completa: **273 pruebas, 273 aprobadas, cero fallos**. Compilación final correcta. El último ajuste visual eliminó una tarjeta residual de aprendizaje; después se recompiló y se completó la revisión de navegador.

La prueba real con `qwen2.5:1.5b` interpretó «cien pesos y medio» como **100.50** para el campo `monto` de `gasto`, en aproximadamente 19 segundos. No hubo ejecuciones antes de confirmar; al confirmar el valor, EMMA preguntó de qué fue el gasto. Es una prueba puntual, no una garantía de precisión o velocidad para cualquier expresión. El modelo pequeño puede devolver una interpretación incorrecta o desconocida: por eso se revisa y confirma antes de aplicarla.

En Edge se completaron una tarea y un gasto por mensajes, se verificó que no existían formularios ni paneles automáticos dentro del chat y se confirmó que no había escrituras antes de las confirmaciones. El tour avanzó al crear y consultar la tarea, pero no al realizar una acción ajena al paso en curso. La base personal de la instancia de prueba permaneció vacía; toda la práctica se ejecutó en la base aislada, que se finalizó y limpió al terminar.

Evidencias: `evidencias/chat-fluido-pruebas-2026-11-25.log`, `evidencias/chat-fluido-escritorio-2026-11-25.png` y `evidencias/chat-fluido-mobile-2026-11-25.png`.

## Ejecución y continuidad

Ejecutar `iniciar-emma.cmd` y recargar la página para usar la compilación actual. Escribir «crea una tarea» y responder a EMMA desde el mismo cuadro. Para practicar sin registros personales, iniciar `/ayuda comenzar`; al terminar, `/ayuda finalizar` limpia la demostración. Las sesiones vencidas siguen recuperándose en una nueva base aislada.

Archivos principales:

- `backend/conversation-skills.cjs`: diálogo, preguntas, interpretaciones y confirmaciones de respuestas.
- `backend/conversation-result.mjs`: resultados textuales compartidos por backend y presentación del historial.
- `backend/server.cjs`: adaptación de respuestas, continuación contextual y reutilización de gestores existentes.
- `backend/skill-router.cjs`: distinguir una sugerencia confirmada de una operación efectivamente completada antes de ofrecer aprender.
- `frontend/src/App.jsx`: envío en modo conversación y eliminación de paneles automáticos.
- `backend/tests/conversation-chat.test.cjs` y `backend/tests/fixtures/conversation-model.cjs`: ocho pruebas nuevas de conversación y respuestas contextuales.

Los datos a medio completar y las propuestas de interpretación son estado transitorio: si el proceso se reinicia antes de preparar un borrador del servicio, hay que volver a pedir esa acción. Los registros ya confirmados y las expresiones aprendidas se conservan en SQLite. No se borraron ni reemplazaron datos personales.
