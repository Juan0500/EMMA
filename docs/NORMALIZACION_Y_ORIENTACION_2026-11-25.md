> Última revisión: [Chat fluido y respuestas contextuales](CHAT_FLUIDO_Y_RESPUESTAS_CONTEXTUALES_2026-11-25.md). Sustituye los formularios automáticos por preguntas y confirmaciones por mensajes. Verificación: 273/273.

# EMMA PC — normalización y orientación de habilidades

Actualización: 25 de noviembre de 2026. Complementa `CORRECCIONES_CHAT_Y_TOUR_2026-11-25.md`.

## Funcionamiento

1. Antes de enviar, la interfaz normaliza Unicode, espacios de borde y caracteres invisibles. El backend repite la normalización para los clientes externos. Se conserva el texto con nombres, tildes, cifras, signos, direcciones y valores. Otra representación, separada, sirve para comparar intenciones sin depender de mayúsculas, acentos, puntuación o encabezados como «EMMA, por favor». Esta clave de intención no se usa como parámetros de las operaciones.
2. Se consultan las expresiones aprendidas, estructuras del catálogo y reglas locales. El catálogo ahora incluye ejemplos de intención, términos por grupo y tipo de acción. Si esas señales identifican una opción única, se propone sin gastar una consulta al modelo.
3. Cuando hace falta, Qwen recibe las acciones válidas y ejemplos del mismo catálogo. El contexto actual tiene prioridad, pero el usuario puede cambiar a otra habilidad. Sin contexto, puede clasificar primero el grupo y después la acción. Solo se aceptan identificadores de las opciones ofrecidas; no se ejecuta código ni parámetros generados por el modelo. No se ofrece una acción destructiva si el pedido no presenta una intención compatible.
4. La habilidad sugerida aparece en el chat. El usuario puede confirmarla con «Sí», completar los datos, elegir otra acción o descartarla. Las operaciones mantienen sus confirmaciones habituales. Una aclaración como «me refería a…» puede corregir la sugerencia sin perder la expresión original que se quería enseñar.
5. Después de completar y confirmar la operación se ofrece aprender la expresión general. Solo al pulsar **Confirmar y aprender expresión** se guarda su asociación con la acción en SQLite. El usuario puede editar la frase o rechazar el aprendizaje. Se rechazan números, negaciones, enlaces y valores particulares conocidos de la operación; una regla existente no se reasigna silenciosamente a otra acción.
6. La próxima vez se abre la acción correspondiente con los pedidos de datos y confirmaciones habituales. No se reutilizan nombres, montos ni fechas de la operación anterior. La prueba de reinicio verifica que esto funciona incluso cuando el modelo está deshabilitado.

Todo continúa siendo local: el mismo `qwen2.5:1.5b` de Ollama. No se descargó ni ejecutó un segundo modelo. El aprendizaje consiste en reglas confirmadas en SQLite.

## Cómo probar

Ejecutar `iniciar-emma.cmd` y recargar EMMA. En el chat, escribir una solicitud como «EMMA, por favor dejame un pendiente». Si aparece una sugerencia, confirmarla o corregirla. Completar una tarea propia, revisar el borrador y confirmar. Cuando EMMA ofrezca aprender, dejar solo la forma general de pedir la acción y confirmar el aprendizaje. Reiniciar EMMA y repetir esa expresión: debe volver a la acción sin pedir al modelo que la interprete.

El tour sigue dando instrucciones y ejemplos editables. No convierte el mensaje en un ejemplo predefinido. Los formularios, resultados, aclaraciones y confirmaciones permanecen en el chat.

## Matriz de validación

| Funcionalidad | Estado | Evidencia |
| --- | --- | --- |
| Normalización compartida antes del envío y en backend | Implementada y probada | Unicode, prefijos, idempotencia, cifras, nombres, signos y negaciones |
| Consulta local antes del modelo | Implementada y probada | Reglas del catálogo y expresiones aprendidas |
| Orientación sin contexto y cambio de habilidad | Implementada y probada | Clasificación simulada y validación de identificadores |
| Confirmar o corregir una sugerencia | Implementada y probada | Router y API HTTP |
| Aprendizaje explícito sin datos particulares | Implementada y probada | Valores de formularios, negaciones, persistencia y conflictos |
| Persistencia tras reiniciar sin usar Qwen | Implementada y probada | Proceso HTTP reiniciado con llamadas al modelo deshabilitadas |
| Recorrido libre y acciones dentro del chat | Implementada y probada | Suite completa y revisión con Edge |
| Qwen instalado realmente en la PC | Prueba puntual aprobada | «Ya quedó resuelto ese pendiente» → `completar_tarea`, una llamada, 21.131 ms, cero reglas guardadas |
| Traslado a Android | Pendiente | Este cambio corresponde a PC |

Resultado final: **259 pruebas aprobadas, cero fallos**, y compilación de Vite correcta. Registro: `evidencias/normalizacion-orientacion-pruebas-2026-11-25.log`.

## Límites y continuidad

Qwen de 1,5B puede interpretar mal expresiones abiertas: las primeras pruebas reales confundieron un pendiente personal con propuestas de funciones o memoria. Se añadieron ejemplos y señales locales al catálogo, se redujeron las opciones compatibles y se verificó una expresión nueva con el modelo real. Esto no garantiza comprender cualquier frase; el usuario revisa la sugerencia y puede elegir otra opción. La prueba puntual no representa una medición general de precisión o velocidad.

El límite de carga de 25 segundos fue insuficiente en una consulta real. La clasificación ahora permite hasta 110 segundos por solicitud al modelo; es ajustable con `EMMA_SKILL_MODEL_TIMEOUT_MS` (5 a 120 segundos). Los fallos devuelven opciones del catálogo. Las consultas de varios pasos pueden demorar más que una sola clasificación; las reglas aprendidas evitan repetirlas.

Archivos principales: `backend/message-normalization.mjs`, `backend/skill-router.cjs`, `backend/skill-catalog.json`, `backend/server.cjs`, `frontend/src/App.jsx`, `frontend/src/SkillActionCard.jsx`. Nuevas pruebas: `tests/EMMA_Normalizacion__message.test.mjs`, `backend/tests/skill-orientation-integration.test.cjs` y su fixture. Pruebas ampliadas en `backend/tests/skill-router.test.cjs`.

No se borraron ni sustituyeron registros personales. Las pruebas usaron bases temporales independientes.


## Corrección posterior del indicador de modelo

El 25/11 se verificó Ollama en 11434 y los endpoints de EMMA en 3002 y 5173: ambos devolvieron disponibilidad de `qwen2.5:1.5b`. Se corrigió `iniciar-ollama.ps1`: al estar cerrado el servicio, ahora inicia `ollama.exe serve`, en vez de abrir el ejecutable sin argumentos. No se detuvo ni reemplazó el servicio que ya estaba funcionando.

El indicador ahora distingue un modelo ausente de un servicio inaccesible, muestra el diagnóstico concreto y reintenta cada tres segundos tras un fallo y al volver a la ventana. La consulta no carga el modelo en memoria. Se añadieron tres pruebas de diagnóstico (todas aprobadas), se compiló la interfaz y se verificaron los dos endpoints reales después de actualizar. La batería completa anterior permanece en 259/259; para este ajuste se ejecutaron las tres pruebas específicas.


### Sesión del tour caducada: falso desconectado reproducido y corregido

Se reprodujo otro caso enviando una cookie de demostración caducada: `/api/model/status` respondía 409 antes de consultar Ollama. Las comprobaciones anteriores sin esa cookie no reproducían este caso. El middleware ahora deja pasar únicamente la consulta GET del estado del modelo al servicio compartido, independientemente de la sesión del tour. Las rutas de datos y operaciones siguen rechazando una sesión caducada con 409.

Verificación posterior: cinco pruebas específicas aprobadas y compilación correcta. En Edge, con una cookie caducada, la interfaz mostró **Modelo disponible**, el diagnóstico identificó `qwen2.5:1.5b`, la consulta de datos siguió respondiendo 409 y no hubo errores JavaScript. Los errores de conexión al backend ahora se etiquetan como **EMMA sin conexión**, para no atribuirlos incorrectamente a Ollama.


### Recuperación completa del chat e historial tras reiniciar

La corrección del indicador no recuperaba la sesión: el historial seguía recibiendo HTTP 409 y el chat ignoraba respuestas 409 que solo contenían `error`. Se corrigieron ambos puntos.

El servidor identifica una práctica caducada mediante `code: DEMO_EXPIRED` y expone `expired` en el estado de demostración. El cliente compartido `session-fetch.mjs` recupera una nueva base temporal antes de repetir una petición rechazada por ese código. Varias consultas simultáneas comparten una sola recuperación. La petición se reintenta una vez; nunca se elimina la cookie para reenviar la acción a datos personales. Los otros errores 409 mantienen su significado y no se reintentan automáticamente. Si no puede iniciarse la práctica, el error se muestra y no se ejecuta la petición.

La interfaz informa que inició una práctica nueva, descarta identificadores de borradores y pasos del tour que pertenecían a la sesión vencida, y permite seguir conversando. Para volver a los datos personales, usar **Finalizar y limpiar**. Las peticiones a los endpoints de inicio/finalización de demostración no se interceptan ni repiten.

Verificación final: **265/265 pruebas aprobadas**, compilación correcta. En Edge, partiendo de una cookie caducada, se verificaron historial HTTP 200, respuesta de EMMA a **crea una tarea**, formulario de tarea, confirmación y guardado de una tarea temporal. Se compararon los registros personales antes y después: sin modificaciones. Cero errores JavaScript. El navegador de prueba finalizó y limpió su propia práctica.

Evidencias: `evidencias/recuperacion-sesion-pruebas-2026-11-25.log` y `evidencias/recuperacion-sesion-2026-11-25.png`. Archivos: `backend/demo-session.cjs`, `frontend/src/session-fetch.mjs`, `frontend/src/main.jsx`, `frontend/src/App.jsx`, `tests/EMMA_Sesion__recovery.test.mjs`.
