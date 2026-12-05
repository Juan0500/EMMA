> Revisión actual: [Qwen como agente, 26/11](AGENTE_QWEN_2026-11-26.md). El cliente PC utiliza interpretación del modelo antes del parser anterior.

> Última revisión: [Chat fluido y respuestas contextuales](CHAT_FLUIDO_Y_RESPUESTAS_CONTEXTUALES_2026-11-25.md). Sustituye los formularios automáticos por preguntas y confirmaciones por mensajes. Verificación: 273/273.

> Actualización final de recuperación de sesiones: 265/265 pruebas y chat/historial verificados en navegador con práctica caducada. Ver el documento del 25/11 enlazado debajo.

> Última actualización: [Normalización y orientación de habilidades, 25/11](NORMALIZACION_Y_ORIENTACION_2026-11-25.md). Verificación final: 259/259.

> Actualización del 25/11: consultar [Correcciones del chat y tour libre](CORRECCIONES_CHAT_Y_TOUR_2026-11-25.md). Sustituye el comportamiento anterior que llevaba las acciones al panel o convertía los ejemplos en comandos. Última batería: 254/254.

# EMMA — Estabilización de PC, 23/11/2026

Alcance: estabilizar las habilidades ya existentes en PC. No se incorporaron nuevas capacidades externas ni se trasladaron estos cambios a Android.

## Estado de verificación

- Compilación de producción React/Vite correcta.
- Suite automatizada completa: 251 pruebas aprobadas, 0 fallos.
- Pruebas de servidor real: formularios de todas las acciones; tareas, finanzas, memoria, módulos, habilidades futuras, playlists, lugares, alias y supermercado.
- Una tarea personal preexistente permanece idéntica después de usar y limpiar la demostración. Sus movimientos financieros tampoco se alteran.
- Qwen local real: conversación general e interpretación contextual. La clasificación devuelve un formulario revisable, nunca ejecuta una operación.
- Edge: escritorio 1366 × 900 y pantalla emulada de 390 × 844. Sin desbordamiento horizontal ni errores JavaScript en el flujo revisado. Todos los botones inspeccionados tienen estilo; incluye el selector de archivos.
- Pendientes de validación manual: micrófono y escucha física, ensayo de clase completo con los motores locales encendidos y revisión en el teléfono real. Android no está actualizado por este trabajo.
- AnythingLLM queda deliberadamente fuera de las operaciones ejecutables de demostración. El tour explica esta restricción. No se afirma que su índice se vuelva temporal.

## Arquitectura aplicada

### Uso actual: inicio breve y sugerencias editables

El inicio predeterminado tiene **10 pasos esenciales**: crear, listar y completar una tarea; registrar un ingreso y un gasto; consultar el saldo. Al terminar se puede finalizar la práctica o continuar con las otras **86 etapas**, conservando los datos y sin repetir los pasos iniciales. `/ayuda continuar` solo habilita la ampliación después de completar lo esencial. `/ayuda completo` permite iniciar una práctica nueva con el recorrido original completo.

Tocar una sugerencia **rellena y enfoca el campo del chat sin enviarla**. Se puede editar y enviar normalmente. Los pasos rápidos también ofrecen **Enviar ahora**. Las confirmaciones solo preparan el texto para que el usuario revise y lo envíe aparte.

El reconocimiento ignora mayúsculas, tildes y signos, y admite errores de tipeo pequeños, incluidas letras transpuestas. Ejemplo probado: **Confimar** se reconoce como **Confirmar** ante una propuesta pendiente. El mismo criterio se aplica a títulos de acciones y expresiones aprendidas, mostrando el formulario correspondiente. No aproxima números, importes ni negaciones; las coincidencias ambiguas se dejan al flujo de aclaración.

Se comprobó en Edge: prellenado sin envío ni cambios en la conversación, foco del campo, diez pasos con errores de tipeo, finalización de la etapa breve y continuación sin reiniciar los datos. Se verificó que quedan una tarea completada y dos movimientos financieros después de lo esencial. La ampliación seguida del inicio breve también se probó completa mediante el servidor y SQLite reales, con el modelo simulado y las funciones de hardware declaradas como manuales.

Fuentes nuevas: `backend/text-match.mjs`; pruebas: `tests/EMMA_Guia_Breve__matching.test.mjs`, ampliaciones en `backend/tests/skill-router.test.cjs`, `backend/tests/demo-integration.test.cjs` y `tests/EMMA_Guia_Lineal__flow.test.mjs`.

### Distribución y recorrido completo

El cuadro visible se llama **EMMA te acompaña**. El recorrido completo conserva 96 etapas lineales: EMMA explica una sola acción, sugiere una frase y espera a que el usuario la escriba en el chat. El avance ocurre después de la respuesta real; las confirmaciones son etapas separadas y los errores o datos incompletos no hacen avanzar. Se reconocen también resultados equivalentes de tareas y finanzas.

Para empezar, abrí Ayuda y escribí **/ayuda comenzar**. Escribí las sugerencias y las confirmaciones en el chat. No hay botones de ejecutar ni de avanzar dentro del recorrido. **/ayuda finalizar** termina y limpia la práctica. **/ayuda omitir** solo está permitido en las etapas condicionales del dispositivo o integraciones desactivadas. Hay 9 etapas de ese tipo; no se afirman como probadas automáticamente.

La guía grande reserva una columna a la derecha y reduce el ancho del chat. El zorro ocupa un espacio propio junto al panel. En pantallas estrechas, guía y chat se distribuyen verticalmente sin taparse. Solo un cuadro pequeño puede flotar. El tamaño sigue siendo ajustable y el scroll es independiente. Las letras de la guía son de 12–13 px y los encabezados de 15–17 px.

Verificado en Edge: escritura de ejemplos y Confirmar, avance automático, mensaje incorrecto sin avance, ausencia de botones de ejecución, y ninguna intersección entre chat, guía y zorro antes o después de redimensionar. Pantallas revisadas: 1440 × 900 y 390 × 844.

Pruebas nuevas: `tests/EMMA_Guia_Lineal__flow.test.mjs`. Recorren las operaciones reales y SQLite en una base temporal. Para esa prueba completa se simula únicamente la respuesta de Ollama mediante `backend/tests/fixtures/guide-model.cjs`; no se presenta como una prueba física de micrófono, audio o integraciones externas.

Fuentes principales: `frontend/src/guided-tour.mjs`, `guide-layout.mjs`, `TourChatCard.jsx`, `EmmaThought.jsx`, `ZorroAnimado.jsx`, `App.jsx` y `emma-thought.css`.

### Interfaz anterior: guía flotante (reemplazada)

La navegación del tour, el catálogo, los formularios de interacción, el aprendizaje y los controles de confirmación se concentran en un único pensamiento junto al zorro. El chat muestra solicitudes operativas y resultados reales, sin insertar una tarjeta nueva por cada paso. Este cambio de presentación reemplaza la ubicación anterior de los formularios descrita en las primeras revisiones.

Abrí **Ayuda · EMMA**, **Habilidades**, **Documentos** o tocá los tres puntos junto al zorro. Cambiá el tamaño arrastrando la esquina inferior derecha o usando el control ↔. El pensamiento tiene su propio scroll; se puede minimizar con − y volver a abrir sin perder el borrador del formulario. Al mover al zorro, el cuadro lo acompaña y se mantiene dentro de la pantalla.

Los menús nuevos no se guardan como intercambios del historial. Las tarjetas antiguas se ocultan en la presentación sin borrar registros. Se verificaron en Edge: navegación sin duplicados, confirmación de tarea, tamaño ajustable, scroll independiente, conservación del borrador y límites a 390 × 844. Las pruebas nuevas están en `tests/EMMA_Pensamiento__presentation.test.mjs` y `backend/tests/thought-history.test.cjs`.

Archivos de esta revisión: `App.jsx`, `AppTools.jsx`, `ZorroAnimado.jsx`, `EmmaThought.jsx`, `SkillsMenu.jsx`, `emma-thought.css`, `chat-presentation.mjs`, `backend/interaction-views.json` y `backend/chat-history.cjs`.

El catálogo central es `backend/skill-catalog.json`: 14 grupos y 61 acciones existentes. Cada acción declara identificador, grupo, descripción, parámetros, validaciones, ejemplos, confirmación, disponibilidad y política de demostración. Lo consumen el menú, la ayuda, el catálogo de capacidades y el intérprete.

Los botones envían identificadores reales mediante `/accion <id>`. Primero se muestra un formulario con parámetros declarados; después se llama a un adaptador explícito. El contenido de texto del botón no se interpreta libremente con Qwen. El chat presenta la frase legible al usuario.

La interpretación sigue este orden cuando no hay una operación esperando confirmación: expresión aprendida, reglas locales y contexto, clasificación de Qwen limitada al catálogo de la habilidad y, si no hay una acción válida, opciones dentro del chat. El modelo no aporta SQL, código, endpoints ni operaciones arbitrarias. Las acciones propuestas siguen necesitando revisión, datos y las confirmaciones correspondientes.

Después de aclarar una solicitud se ofrece aprender la expresión. Solo la confirmación del usuario escribe la asociación en la tabla aditiva `emma_skill_aliases`. Se rechazan números, negaciones y datos particulares conocidos del formulario. Las pruebas comprueban la corrección de una propuesta equivocada y la lectura del aprendizaje desde un proceso nuevo.

En tareas y finanzas, los formularios entregan sus parámetros directamente al diálogo validado, sin reconstruirlos mediante interpretación libre. En supermercado se bloquea el cierre vacío o sin total positivo, se pueden editar o quitar productos y se conservan las validaciones transaccionales y la prevención de gastos duplicados.

## Ejecutar y mostrar en clase

1. Cerrá las terminales de una ejecución anterior de EMMA para cargar el código actualizado.
2. Desde la raíz ejecutá `iniciar-emma.cmd`. El iniciador levanta Ollama y los servicios locales configurados.
3. Abrí `http://localhost:5173/`. El backend utiliza `http://127.0.0.1:3002/`.
4. Recargá el navegador. Abrí **Ayuda** o escribí `/ayuda`.
5. Escribí **/ayuda comenzar**. Se inicia una práctica nueva en una base vacía e independiente.
6. Leé la sugerencia de EMMA y escribila en el chat. El recorrido avanza automáticamente cuando se completa la acción.
7. Si el paso pide campos de un módulo o una corrección financiera, enviá el ejemplo del paso siguiente. Las propuestas pendientes conservan sus botones Confirmar/Cancelar.
8. En Perfil, Mi semana y Prioridades, la guía propone los datos en una frase y pide escribir Confirmar antes de guardarlos.
9. Para probar libertad de lenguaje, entrá en una habilidad y usá una frase distinta. Revisá la propuesta de Qwen o usá **Elegir otra acción**. Completá sus datos, confirmá y aceptá aprender solo una expresión general.
10. Terminá escribiendo **/ayuda finalizar**. Se elimina la base de demostración y se vuelve a los datos personales.

El chat temporal normal solo omite el historial: sus operaciones confirmadas permanecen. La demostración es un modo separado e identificado con una franja visible.

## Aislamiento y limpieza

Cada demostración utiliza otro proceso del mismo backend y un directorio generado en TEMP con su propio SQLite. La cookie de sesión dirige las peticiones a ese proceso antes de acceder a las rutas personales. Una cookie vencida se rechaza; nunca se redirige silenciosamente a la base personal.

Al finalizar, se detiene el proceso temporal y se elimina únicamente su directorio. La sesión mantiene un marcador para recuperar la limpieza después de reiniciar. No se elimina una carpeta que siga asociada a un proceso vivo. Si reiniciaste durante una demostración, finalizala desde Ayuda para limpiar el estado previo.

Los audios importados en demo usan otra base IndexedDB del navegador. Las preferencias y el avatar se restauran al salir. Los enlaces externos se desactivan en las respuestas de demostración. Las rutas y consultas de AnythingLLM también están bloqueadas en ese modo.

La base personal no se borró, reemplazó ni reinicializó. La tabla nueva de expresiones se crea de forma aditiva.

## Pruebas automatizadas

Desde la raíz:

~~~powershell
$env:EMMA_DATA_DIR = Join-Path $env:TEMP 'emma-estabilizacion-check'
npm --prefix backend test
npm --prefix frontend run build
~~~

La suite usa directorios temporales y procesos independientes. Sus pruebas críticas nuevas están en:

- `backend/tests/demo-integration.test.cjs`: operaciones reales, registro personal preexistente, formularios del catálogo, edición/eliminación y totales, cierre vacío, integraciones bloqueadas, limpieza y recuperación posterior a un reinicio.
- `backend/tests/skill-router.test.cjs`: reglas equivalentes, clasificación acotada a la habilidad, opciones desconocidas, rechazo de acciones inventadas, corrección del usuario, aprendizaje sin datos particulares y persistencia entre procesos.
- `tests/EMMA_Tour_Interactivo_v4__tour.test.mjs`: cobertura del catálogo en el tour y orden inicial de creación.

Los tests que antes exigían un número fijo de capacidades se actualizaron para comparar contra el catálogo central, conservando la verificación de disponibilidad y filtrado.

## Matriz por grupo

| Funcionalidad | Acciones | Implementación y verificación |
|---|---:|---|
| Organización | 6 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Finanzas | 7 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Supermercado | 9 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Memoria personal | 3 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Perfil y rutina | 6 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Habilidades futuras | 4 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Aprendizaje de expresiones | 2 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Módulos y registros | 7 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Música | 3 | Biblioteca y enlaces locales; enlaces externos desactivados en demo. Escucha física pendiente. |
| Lugares y contextos | 5 | Operaciones y formularios probados con el servidor y SQLite temporales. |
| Qwen local | 1 | Qwen local real probado; nunca ejecuta acciones desde una respuesta libre. |
| Documentos locales | 2 | Integración local existente; desactivada por diseño en demostración. |
| Voz | 3 | Controles y rutas disponibles; prueba física de micrófono y escucha pendiente. |
| Configuración e historial | 3 | Estilos y disposición verificados en Edge; preferencias se restauran al terminar la demo. |

## Matriz de acciones

Todas las acciones de esta tabla existen en el catálogo y aparecen en el tour. Las funciones que dependen de hardware o de una integración externa muestran sus condiciones; no se presentan como verificadas físicamente.

| Identificador | Grupo | Acción | Parámetros | Confirmación | Evidencia o pendiente |
|---|---|---|---|---|---|
| `crear_tarea` | Organización | Crear tarea | descripcion, fecha, hora | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `consultar_tareas` | Organización | Listar pendientes | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `editar_tarea` | Organización | Corregir tarea | id, descripcion | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `completar_tarea` | Organización | Completar tarea | id | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `consultar_tareas_completadas` | Organización | Listar completadas | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `tareas_periodo` | Organización | Consultar tareas por período | periodo | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `saldo_inicial` | Finanzas | Establecer saldo inicial | monto | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `ingreso` | Finanzas | Registrar ingreso | monto, descripcion, categoria | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `gasto` | Finanzas | Registrar gasto | monto, descripcion, categoria | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `consultar_saldo` | Finanzas | Consultar saldo | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `consultar_movimientos` | Finanzas | Ver movimientos | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `editar_movimiento` | Finanzas | Corregir movimiento | id | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `finanzas_periodo` | Finanzas | Consultar movimientos por período | periodo | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_crear` | Supermercado | Crear lista | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_agregar` | Supermercado | Agregar producto | cantidad, unidad, producto, precio | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_cambio` | Supermercado | Establecer cotización | cotizacion | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_editar` | Supermercado | Corregir producto | id, nombre, cantidad, unidad, precio | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_recoger` | Supermercado | Marcar recogido | id | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_devolver` | Supermercado | Volver a pendientes | id | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_listar` | Supermercado | Consultar lista y total | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_eliminar` | Supermercado | Eliminar producto | id | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `compra_finalizar` | Supermercado | Finalizar compra | Sin parámetros | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `memoria_guardar` | Memoria personal | Enseñar recuerdo | recuerdo | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `memoria_consultar` | Memoria personal | Consultar recuerdo | termino | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `memoria_olvidar` | Memoria personal | Olvidar recuerdo | termino | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `perfil_conocer` | Perfil y rutina | Completar perfil | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `perfil_ver` | Perfil y rutina | Consultar perfil | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `rutina_ensenar` | Perfil y rutina | Enseñar rutina | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `rutina_ver` | Perfil y rutina | Consultar rutina | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `rutina_plan` | Perfil y rutina | Organizar semana | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `prioridades` | Perfil y rutina | Registrar y revisar prioridades | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `habilidad_crear` | Habilidades futuras | Registrar idea | descripcion | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `habilidad_listar` | Habilidades futuras | Listar ideas pendientes | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `habilidad_estado` | Habilidades futuras | Marcar implementada | id | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `habilidad_todas` | Habilidades futuras | Ver todas las habilidades | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `alias_crear` | Aprendizaje de expresiones | Enseñar expresión | frase, objetivo | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `alias_usar` | Aprendizaje de expresiones | Probar expresión aprendida | frase | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `modulo_crear` | Módulos y registros | Crear módulo | nombre | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `modulo_listar` | Módulos y registros | Ver módulos | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `modulo_agregar` | Módulos y registros | Agregar registro | modulo | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `modulo_consultar` | Módulos y registros | Consultar registros | modulo | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `modulo_editar` | Módulos y registros | Editar registro | id, modulo | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `modulo_archivar` | Módulos y registros | Archivar registro | id, modulo | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `diagrama` | Módulos y registros | Abrir editor visual | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `playlist_guardar` | Música | Guardar playlist | nombre, url | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `playlist_listar` | Música | Consultar y reproducir música | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `audio_importar` | Música | Importar audio propio | Sin parámetros | Según el control o servicio | Ruta y almacenamiento aislado; escucha manual pendiente. |
| `lugar_crear` | Lugares y contextos | Guardar lugar | nombre, mensaje | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `lugar_regla` | Lugares y contextos | Configurar acción de llegada | lugar, accion | Sí, mediante propuesta | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `lugar_llegar` | Lugares y contextos | Avisar llegada | lugar | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `lugar_reglas` | Lugares y contextos | Consultar reglas | lugar | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `lugar_listar` | Lugares y contextos | Consultar lugares | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `qwen_pregunta` | Qwen local | Conversar con Qwen | pregunta | Según el control o servicio | Modelo local real y pruebas de contrato. |
| `documentos_panel` | Documentos locales | Subir y listar documentos | Sin parámetros | Según el control o servicio | Bloqueada en demo; no ejecuta AnythingLLM. |
| `documentos_preguntar` | Documentos locales | Consultar documentos | pregunta | Según el control o servicio | Bloqueada en demo; no ejecuta AnythingLLM. |
| `voz_dictar` | Voz | Dictar al micrófono | Sin parámetros | Según el control o servicio | Formulario/control probado; hardware pendiente. |
| `voz_escuchar` | Voz | Escuchar respuesta | Sin parámetros | Según el control o servicio | Formulario/control probado; hardware pendiente. |
| `voz_configurar` | Voz | Configurar y probar voz | Sin parámetros | Según el control o servicio | Formulario/control probado; hardware pendiente. |
| `configuracion` | Configuración e historial | Ajustes, avatar y preferencias | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `historial` | Configuración e historial | Consultar historial | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |
| `chat_temporal` | Configuración e historial | Activar chat temporal | Sin parámetros | Según el control o servicio | Formulario y adaptador verificados; recorridos automáticos de datos. |

## Archivos de esta entrega

- `backend/server.cjs`
- `backend/chat-habilidades.cjs`
- `backend/emma-modelo-local.cjs`
- `backend/skill-catalog.json`
- `backend/skill-router.cjs`
- `backend/demo-session.cjs`
- `frontend/src/App.jsx`
- `frontend/src/AppTools.jsx`
- `frontend/src/TourChatCard.jsx`
- `frontend/src/SkillActionCard.jsx`
- `frontend/src/ChatSkillsCard.jsx`
- `frontend/src/app-tools.css`
- `frontend/src/emma-tour-data.mjs`
- `backend/emma-guia-chat.cjs`
- `backend/habilidades.cjs`
- `frontend/src/demo-storage.js`
- `frontend/src/MusicLibrary.jsx`
- `backend/tests/demo-integration.test.cjs`
- `backend/tests/skill-router.test.cjs`
- `tests/EMMA_Tour_Interactivo_v4__tour.test.mjs`
- `backend/finance-dialog.cjs`
- `backend/catalogo-consciente.cjs`
- `backend/tests/habilidades.test.cjs`
- `backend/tests/perfil-y-capacidades.test.cjs`
- `frontend/src/AprendizajeChat.jsx`
- `backend/task-dialog.cjs`

También se regeneró `frontend/dist` con Vite. No se incluyen node_modules, modelos ni datos personales en esta entrega de fuentes.
El README enlaza esta matriz. Las confirmaciones activas de olvido de memoria y limpieza del historial también se realizan dentro del chat, sin cuadros nativos adicionales.

## Continuidad para otro chat

### Corrección posterior: «Inicio inválido» al abrir el tour

Se reprodujo el fallo usando `node --watch`, el modo que utiliza `iniciar-emma.cmd`. La demostración interpretaba el primer mensaje IPC del proceso como señal de inicio, aunque podía ser una notificación interna de dependencias de Node. Las pruebas anteriores arrancaban el backend sin ese modo y no detectaban el problema.

Se agregó una señal explícita `emma:ready` con validación del puerto. Los demás mensajes se ignoran. El proceso temporal tampoco hereda los argumentos de vigilancia ni `WATCH_REPORT_DEPENDENCIES`. La prueba nueva `backend/tests/demo-watch.test.cjs` reproduce el arranque real y comprueba el manejo de mensajes ajenos al protocolo.

Se verificó también el backend activo en el puerto 3002: inicio, catálogo temporal y limpieza respondieron HTTP 200. No se modificaron datos personales.

Evidencias: [resultado de la suite](evidencias/estabilizacion-pruebas.log), [escritorio](evidencias/estabilizacion-escritorio.png), [pantalla estrecha](evidencias/estabilizacion-mobile.png) y [selector de archivos con estilo](evidencias/estabilizacion-configuracion.png).

Leer este documento, revisar el catálogo y ejecutar las dos órdenes de verificación antes de continuar. No borrar la base personal. Las validaciones manuales pendientes están descritas arriba; la siguiente etapa es el ensayo en PC y después una migración explícita a Android.

Para el artículo, la cronología correcta es: desarrollo inicial en PC, acceso remoto previsto con Tailscale y evolución posterior a inferencia en Android para evitar depender de una laptop siempre encendida. Esta estabilización corresponde a PC.

