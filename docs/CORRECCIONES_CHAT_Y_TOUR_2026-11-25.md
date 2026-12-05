# EMMA PC: chat y tour libre — 25 de noviembre de 2026

## Resultado

El panel del zorro queda reservado a instrucciones del recorrido. Los formularios, selectores de habilidades, documentos, aclaraciones, aprendizaje y confirmaciones se presentan en el chat. La guía no sustituye los mensajes del usuario por comandos ocultos ni guarda ejemplos predefinidos. Las sugerencias son editables y no se envían automáticamente.

El inicio conserva diez pasos esenciales. Cada paso describe la funcionalidad, sus campos y una forma de pedirla. Los nombres, importes, fechas e identificadores los elige el usuario. El avance usa el resultado de la operación y los identificadores del catálogo; no exige repetir el ejemplo en los casos reconocidos. Los pasos que necesitan interacción con formularios o dispositivos indican cómo usarlos y requieren una continuación explícita; no simulan haber ejecutado la función.

## Matriz

| Funcionalidad | Estado | Evidencia |
| --- | --- | --- |
| Datos propios en tareas y acciones del catálogo | Implementada y probada | Parser de catálogo, recorrido completo, Edge con «Regar mi jazmín» |
| Mayúsculas, tildes y pequeños errores de escritura | Implementada y probada | Matching por palabra, CREAA/TAREAA, CONFIMAR, /AYUDA COMENSAR |
| Rechazo de borradores mediante negaciones | Implementada y probada | NO GRACIAS, mejor no, no lo hagas, no quiero guardar, no confirmes, NEGATIVO, Canclelar; conteo SQLite sin cambios |
| Confirmaciones dentro del chat, incluso durante el tour | Implementada y probada | API y comprobación DOM en Edge |
| Habilidades y documentos dentro del chat | Implementada | Navegación de habilidades comprobada en Edge; documentos conserva su integración existente |
| Conversación independiente mientras la guía está activa | Implementada y probada | Pregunta general con modelo simulado sin avanzar la etapa |
| Cancelar y volver a intentar la funcionalidad | Implementada y probada | Edge: cancelar devuelve al paso anterior sin guardar |
| Datos personales y demostración separados | Conservada y probada | Regresiones de aislamiento y limpieza temporal |
| Traslado a Android | Pendiente | Fuera del alcance de este ajuste de PC |

La tolerancia no equivale a comprender cualquier falta de ortografía: las solicitudes ambiguas conservan las aclaraciones y validaciones. Las cifras no se aproximan. La interpretación de Qwen sigue limitada por el catálogo. La prueba de conversación utiliza un modelo simulado; no mide calidad ni latencia del modelo real instalado.

## Ejecución

Desde la raíz del proyecto, ejecutar `iniciar-emma.cmd` y recargar la página del navegador. Escribir `/ayuda comenzar` para practicar en la base independiente. Escribir una tarea propia, por ejemplo `Creá una tarea para Regar mi jazmín mañana a las 19:30`. Revisar el borrador y responder `Confirmar`, corregirlo o rechazarlo con `No gracias`. Los mismos controles también están disponibles dentro del chat.

`/ayuda pausar` cierra la guía sin finalizar la demostración: el indicador de demostración permanece activo. `/ayuda finalizar` termina la demostración y limpia sus datos temporales. Abrir Habilidades o Documentos muestra sus herramientas en el chat y cierra el panel auxiliar.

## Verificación

- `npm --prefix backend test`: 254 pruebas, 254 aprobadas, cero fallos.
- `npm --prefix frontend run build`: compilación correcta.
- Edge: prueba real de escritura, avance, cancelación sin guardado, confirmación, datos propios y habilidades en el chat; cero errores JavaScript. Qwen sustituido por una respuesta de prueba.
- Registro completo: `docs/evidencias/chat-tour-pruebas-2026-11-25.log`.
- Captura: `docs/evidencias/chat-tour-libre-2026-11-25.png`.

## Archivos principales

Backend: `catalog-parser.cjs`, `text-match.mjs`, `server.cjs`, `chat-history.cjs`. Frontend: `App.jsx`, `TourChatCard.jsx`, `guided-tour.mjs`, `emma-tour-entry.mjs`, `chat-presentation.mjs`. Pruebas añadidas/ampliadas: parser del catálogo, matching de guía, integración de demostración e historial/presentación.

No se borraron ni reemplazaron datos personales. Las pruebas usaron directorios temporales propios.
