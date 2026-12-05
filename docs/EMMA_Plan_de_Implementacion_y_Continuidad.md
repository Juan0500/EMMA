# EMMA — Plan de implementación y continuidad

**Versión del plan:** 1.1 · **Fecha:** 03/11/2026 (Uruguay)  
**Estado:** ANÁLISIS TERMINADO / IMPLEMENTACIÓN NO INICIADA  
**Base analizada:** `EMMA(2).rar` (raíz del proyecto: `EMMA/`)  
**SHA-256 del archivo base:** `b282fe07a99ddca1e41fafe06f5f0ab2c63f09b421d288099e70f4fbac65d51c`

> **Decisión vigente, solicitada después del primer pedido:** **no corregir ni repetir la animación de caminar**. Eliminar por completo la lógica de paseos automáticos y dejar de usar `emma-zorro-caminando.webm`. El zorro debe permanecer en una posición inicial fija, ser arrastrable, conservar sus demás animaciones y repetir **pensando** hasta recibir la respuesta del modelo. Esta decisión **reemplaza** cualquier propuesta anterior de mantener el video de caminar en bucle.

## 1. Finalidad y límites

Preparar y ejecutar, por etapas, mejoras de EMMA sin perder las funciones existentes: zorro, acceso privado desde celular mediante Tailscale, interfaz centrada en el chat, habilidades agrupadas y acceso a todas las habilidades **realmente implementadas** desde acciones rápidas. Este archivo sirve también como documento de relevo para otro chat o persona.

**Este documento es únicamente un plan:** no se modificó el código fuente del proyecto, no se instaló Tailscale en la computadora de la persona usuaria y no se verificó una conexión celular real. Los pasos no ejecutados se identifican expresamente.

## 2. Diagnóstico comprobado en los archivos

| Zona | Situación observada | Consecuencia |
|---|---|---|
| `frontend/src/ZorroAnimado.jsx` | `proximoPaseo()`, temporizadores y estados `paseo`/`reinicio` disparan trayectorias aleatorias; importa `emma-zorro-caminando.webm`. | Movimiento automático contrario al nuevo requisito. |
| Videos del zorro | Los archivos `reposo`, `pensando`, `feliz`, `saludando` y `caminando` existen en el RAR y duran aprox. **5,168 segundos**. El elemento `<video>` no tiene atributo `loop`. | `pensando` puede detenerse si el modelo demora más de un ciclo. |
| `frontend/src/App.jsx` | La propiedad `estado` del zorro se alimenta de `loading`, `transcribing`, `recording` y `voiceState`; `enviarTexto()` usa `/api/chat`. | Ya existe una señal de espera, pero conviene separar la **respuesta recibida** del refresco de historial y otros estados. |
| `frontend/src/index.css` y `App.jsx` | Header, pestañas del historial, limpiar chat, panel de bienvenida y barra horizontal de acciones compiten por altura con `.chat-stream`. | Zona de mensajes demasiado baja, especialmente en móviles. |
| `frontend/src/App.jsx` (`ResultCard`) | La consulta de habilidades `kind: "skills"` representa cada habilidad como una tarjeta independiente. | Respuesta visualmente extensa. |
| `frontend/src/App.jsx` | El array estático `accesos` tiene **6 botones**. | No expone todas las funciones disponibles. |
| `backend/habilidades.cjs` | `CATALOGO` declara **10 habilidades vigentes**, agrupadas por organización, finanzas, memoria, conversación y voz. | Fuente inicial de verdad para el menú; no confundir con habilidades futuras. |
| `backend/guia-intenciones.cjs` | `ACCIONES` ofrece **8 acciones guiadas**. | Se necesita mapear acciones de interfaz con flujos ejecutables, no solo mostrar nombres. |
| `backend/server.cjs` | `/api/skills` devuelve actuales/futuras y el backend escucha en `127.0.0.1:3001`. | La API puede permanecer privada tras un proxy local. |
| `frontend/vite.config.js` | Vite escucha en `127.0.0.1:5173`, envía `/api` a `127.0.0.1:3001` y ya tiene un host `.ts.net` en `allowedHosts`. | Existe configuración preparatoria para Tailscale, pero no prueba que Serve esté activo en Windows. |
| `iniciar-emma.cmd` | Inicia Piper, backend y frontend y anuncia una URL Tailscale; no instala ni activa Serve. | Faltan configuración/validación de red, arranque persistente y pruebas desde 4G/5G. |

**Arquitectura constatada:** React 19 + Vite 8 (interfaz), Node/Express (API), SQLite local, Qwen por Ollama, Whisper para entrada de voz y Piper para salida de voz. La base se guarda según `README.md` en `%LOCALAPPDATA%\EMMA\emma.sqlite`. Los recursos de voz y el modelo se ejecutan localmente; el celular será cliente de la computadora, no un servidor independiente.

## 3. Requisito A — Zorro fijo, arrastrable y animaciones por estado [P1]

### Comportamiento acordado

1. Al abrir EMMA, mostrar **un solo zorro**, inicialmente en una posición fija y visible (por ejemplo, esquina inferior derecha, separado del cuadro de escritura). No debe caminar ni moverse solo.
2. Permitir arrastrarlo con ratón; en celulares, el mismo comportamiento debe funcionar con el dedo. Conservar posición y tamaño entre recargas mediante `localStorage`. Restringir el desplazamiento al área visible y reajustar al cambiar el tamaño de la ventana o rotar el celular.
3. Conservar `reposo`, `pensando`, `feliz` y `saludando` (y su uso actual para voz/interacciones). **Reposo** significa animación en el lugar: no desplazamiento por pantalla. El clic corto puede activar `feliz`, pero **arrastrar no debe interpretarse como clic**.
4. Mientras una solicitud al modelo espera respuesta, reproducir `emma-zorro-pensando.webm` con `loop` de forma ininterrumpida, incluso si supera los 5,168 segundos. Finalizar el bucle **al recibir la respuesta**; ante error/cancelación también salir de pensar y mostrar estado adecuado, nunca quedar bloqueado.
5. La prioridad de estados debe ser determinista: *esperando modelo* → `pensando`; *grabando* → `saludando`; *hablando* → `feliz` si esa es la asociación vigente; *interacción breve* → `feliz`; *inactivo* → `reposo`. Si se implementa un gesto simultáneo, no debe cortar `pensando` ni perder la respuesta.
6. Mantener la preferencia **Reducir animaciones**: cuando esté activada, representar la espera con una imagen/cuadro estático, sin movimiento de video, manteniendo la indicación textual de carga.

### Cambios técnicos propuestos

- **`frontend/src/ZorroAnimado.jsx`:** quitar importación de `caminando`, `proximoPaseo`, los estados `paseo`/`reinicio` y temporizadores de trayectorias. Añadir controlador de arrastre con Pointer Events (`pointerdown`, `pointermove`, `pointerup`/`pointercancel`), captura del puntero, umbral para distinguir arrastre de toque y límites de pantalla. Persistir coordenadas con una clave nueva, sin modificar el contenido de SQLite.
- **`frontend/src/zorro-animado.css`:** retirar transiciones de `left/top` utilizadas para caminar y la clase de volteo `mirando-izquierda`. Mantener solo transiciones suaves de tamaño si procede. Añadir `touch-action: none` **solo** al objetivo arrastrable, indicaciones `grab`/`grabbing` y controles que sigan siendo clicables.
- **`frontend/src/App.jsx`:** usar una única instancia del zorro durante bienvenida y chat, evitando que el cambio de pantalla desmonte el componente y borre su posición. Introducir una señal de *espera de respuesta* separada de la recarga del historial; conservar las señales de grabación y voz.
- **Reproducción:** `loop` solo para `pensando` (y `reposo` únicamente si su comportamiento anterior lo requiere). Reiniciar al **entrar** en un estado, pero no en cada render; cerrar el bucle cuando cambia el estado. Fallback a la imagen existente si falla el video.
- **Archivo `emma-zorro-caminando.webm`:** eliminar su **referencia** y su lógica. El borrado físico del recurso se deja para la limpieza final, tras confirmar que no hay otras referencias; no se sustituye por otra animación de caminar.

### Criterios de aceptación

- [ ] Tras abrir la app y esperar 60 segundos, el zorro no cambió de coordenadas sin intervención.
- [ ] Arrastrar mueve al zorro y no reproduce `feliz` por accidente; un clic corto sí puede hacerlo.
- [ ] Recargar, cambiar de chat y redimensionar/rotar no pierden ni dejan fuera de pantalla al zorro.
- [ ] Simular una respuesta del modelo de 15 a 30 segundos: `pensando` se repite sin congelarse y se detiene al recibir resultado.
- [ ] Un error de red devuelve al zorro a un estado válido; `reposo`, `feliz` y `saludando` siguen funcionando.
- [ ] El modo de movimiento reducido no genera animaciones en bucle.

## 4. Requisito B — Acceso privado desde celular con Tailscale [P2]

### Qué falta

La laptop debe permanecer **encendida, despierta y conectada**; EMMA, Ollama, backend y Vite (o servidor de producción) deben estar ejecutándose. Instalar e iniciar Tailscale en **Windows y Android**, iniciar sesión en la misma tailnet (o permitir el acceso por políticas de acceso), comprobar MagicDNS y HTTPS, activar **Tailscale Serve** hacia el servicio local y verificar acceso desde datos móviles (Wi-Fi apagado). Sin acceso a la laptop real no puede confirmarse el estado actual de la instalación.

### Prueba inicial sobre la arquitectura existente (Windows/PowerShell)

```powershell
# 1) Arrancar EMMA con iniciar-emma.cmd y verificar la API desde Windows:
Invoke-RestMethod http://127.0.0.1:3001/api/health

# 2) Confirmar conexión e inspeccionar Tailscale:
tailscale status
tailscale serve status

# 3) Compartir solo dentro de la tailnet, con HTTPS:
tailscale serve --bg 5173

# 4) Confirmar el destino y la URL mostrada:
tailscale serve status

# Si se desea apagar la publicación en la tailnet:
tailscale serve off
```

Abrir en Android la dirección **HTTPS `.ts.net` que indique `tailscale serve status`**, estando la VPN Tailscale conectada y sin Wi-Fi. El hostname que ya aparece en `vite.config.js` **debe coincidir** con el real. Si no coincide, agregar únicamente el host concreto bajo control del usuario; **nunca** usar `allowedHosts: true`. No usar `tailscale funnel` para este caso: publica el servicio en Internet.

**Endurecimiento recomendado después de la prueba:** servir `frontend/dist` desde Express (o un servidor estático local con proxy `/api`), y dirigir Tailscale Serve al servidor unificado en `127.0.0.1`. Esto evita usar el servidor Vite de desarrollo como servicio habitual. No exponer `3001`, `11434` (Ollama) ni `5000` (Piper) en `0.0.0.0` ni abrir puertos del router. Restringir el acceso en la política de Tailscale: actualmente EMMA no muestra un inicio de sesión propio por usuario y la tailnet actuaría como principal control de acceso a los datos.

**Pruebas obligatorias:** UI y `/api/health` desde Android externo; chat Qwen, consultas SQLite, entrada de audio con permiso de micrófono del navegador, reproducción de voz, recarga/cierre de pantalla, reconexión y reglas de acceso (otro dispositivo no autorizado debe fallar). Para el micrófono móvil se necesita un origen **HTTPS** válido. Documentar host final y comando ejecutado **sin incluir claves, códigos de autenticación ni tokens**.

## 5. Requisito C — El chat como superficie principal [P3]

Propuesta para PC, Android vertical y horizontal:

- Compactar cabecera (`.app-header`) a logo pequeño, título y botón de Configuración; dejar información técnica y versión en Ajustes.
- Convertir historial (Hoy/Semana/Mes/Historial) en fila compacta y situar “Limpiar hoy” dentro de un menú secundario o de los controles del período.
- El panel de bienvenida, si se conserva, debe desaparecer tras entrar al chat; el zorro flotante no debe ocupar **altura de layout**.
- Reemplazar la fila permanente de 6 chips por **un botón discreto «Acciones»** que abre un panel/menú. El panel se cierra tras elegir acción o salir, liberando espacio para los mensajes.
- Mantener el formulario de escritura y el botón de voz visibles al pie; desplazar solo el contenido de `.chat-stream`. Evitar que el teclado móvil tape la composición; respetar `100dvh` y `safe-area-inset-bottom`.
- Revisar reglas y sobrescrituras de `frontend/src/index.css`, especialmente `.app-shell`, `.main-content`, `.chat-footer`, `.persistent-actions`, `.history-tabs` y los media queries de 850 px/540 px.

**Meta verificable de diseño:** con mensajes y teclado cerrado, el área de conversación debe ser visualmente dominante, preferentemente al menos ~55 % de la altura útil en un celular común. Probar 390×844, 375×667, 844×390 y escritorio 1366×768; revisar accesibilidad con zoom a 200 % y teclado abierto. El mínimo se evalúa con capturas reales, no se declara alcanzado sin pruebas.

## 6. Requisito D — Mostrar las habilidades dentro de una sola tarjeta [P4]

Al preguntar «¿Qué habilidades tenés?» o similares, mostrar **una tarjeta contenedora** `Habilidades de EMMA` con resumen y contador, en lugar de una sucesión de tarjetas que extiende el chat. Dentro, presentar categorías desplegables (Organización, Finanzas, Memoria, Conversación y Voz) y, al expandir, las habilidades individuales con su descripción. En móviles, dejar categorías plegadas por defecto; conservar una opción «Ver todas». Si hay habilidades solicitadas para el futuro, mostrarlas **separadas y claramente marcadas como no disponibles**.

- Ajustar `ResultCard()` para `view.kind === "skills"` en `frontend/src/App.jsx`; extraer a `SkillsResultCard.jsx` si facilita mantenimiento.
- Ajustar `frontend/src/emma-chat-extras.css` y no romper `SkillsPanel.jsx` de administración.
- Conservar el contrato de `/api/skills` y `vistaHabilidades()` salvo necesidad comprobada; la primera mejora puede resolverse en interfaz.
- Validar tanto respuesta de capacidades actuales como pedidos de habilidades futuras y filtros por período.

## 7. Requisito E — Acciones rápidas completas, desplegables y seguras [P5]

Crear un **único menú «Acciones»**, organizado por categorías. Cada grupo se despliega por clic; cada acción abre sus subopciones o un pequeño formulario según el dato necesario. Obtener nombres y grupos del `GET /api/skills` y mantener un **mapa explícito de acciones ejecutables**; no dar por hecho que un título del catálogo equivale a un endpoint seguro. No incorporar habilidades futuras al menú ejecutable.

| Categoría | Opciones visibles propuestas | Forma segura de ejecutar |
|---|---|---|
| Organización | Ver pendientes, ver completadas, crear tarea, completar tarea, buscar por fecha. | Consultas directas; formulario para datos; confirmación existente para cambios. |
| Finanzas | Consultar saldo, ver movimientos, registrar gasto, registrar ingreso, corregir movimiento. | Formularios con monto, descripción e ID cuando corresponda; usar validación y confirmaciones existentes. |
| Memoria | Ver información/recuerdos, enseñar equivalencias, solicitar olvido. | Usar rutas/flujo de memoria existentes; pedir consentimiento explícito al guardar u olvidar. |
| Conversación | Volver a Hoy, Semana, Mes, Historial; buscar mensajes; limpiar mensajes de hoy. | Navegación local o acción existente; limpiar con su resguardo actual. |
| Voz | Dictar mensaje, escuchar respuesta, escoger estilo de voz. | Solicitar permisos y abrir UI existente; no simular que una función de voz es un mensaje de chat. |
| Preferencias y seguimiento | Perfil/«Conocernos mejor», rutina semanal, prioridades (si están disponibles). | Abrir la vista o diálogo ya implementado, no fabricar frases nuevas sin prueba. |

**Importante:** los 10 registros del catálogo representan habilidades **generales**; algunas se despliegan en varias acciones concretas. El backend tiene 8 acciones guiadas, pero no cubre por sí solo todas las variantes del menú. Antes de programar, elaborar un `actionRegistry` estable con `id`, `skillId`, `category`, `label`, `inputSchema`, `handler`, `requiresConfirmation` y `availability`. Reutilizar el backend existente siempre que sea viable; si falta un flujo, implementarlo y probarlo antes de habilitarlo.

**No se debe permitir:** ejecutar una operación financiera o cambiar una tarea mediante un clic sin validar datos y mostrar la confirmación prevista; marcar como disponible una habilidad solo porque figure como «futura»; construir llamadas arbitrarias a API a partir de texto.

## 8. Orden de ejecución y entregables

| Fase | Trabajo | Archivos clave | Prueba de salida | Estado |
|---|---|---|---|---|
| 0 | Copia de seguridad, rama o copia del proyecto, inventario y pruebas de referencia. | `README.md`, `backend/tests/`, `frontend/package.json` | Estado inicial documentado. | PENDIENTE |
| 1 | Zorro fijo/arrastrable; quitar caminar; pensar en bucle hasta respuesta. | `ZorroAnimado.jsx`, `zorro-animado.css`, `App.jsx` | Interacciones y espera prolongada verificadas. | PENDIENTE |
| 2 | Validar Serve/HTTPS/Android externo sin abrir puertos. | `vite.config.js`, scripts de inicio, documentación | UI, API, chat y micrófono en 4G/5G. | PENDIENTE |
| 3 | Rediseñar estructura visual para priorizar chat. | `App.jsx`, `index.css` | Capturas y pruebas responsive. | PENDIENTE |
| 4 | Tarjeta agrupada de habilidades dentro del chat. | `App.jsx`, `emma-chat-extras.css`, opcional componente nuevo | Consulta de habilidades legible y plegable. | PENDIENTE |
| 5 | Menú único y jerárquico de acciones rápidas. | `App.jsx`, componente nuevo, `backend/habilidades.cjs`, rutas si hacen falta | Todas las acciones reales accesibles con validaciones. | PENDIENTE |
| 6 | Regresión, mejoras y documentación final. | `backend/tests/`, frontend y README | Pruebas, build y aceptación manual. | PENDIENTE |

### Comandos de regresión previstos

```powershell
# Desde EMMA\backend:
npm ci
npm test

# Desde EMMA\frontend:
npm ci
npm run build
npm run lint
```

El archivo RAR contiene dependencias Windows en `node_modules`, pero **no** fueron ejecutadas como prueba funcional en esta revisión. En la computadora de desarrollo, `npm ci` debe rehacer el ambiente según los lockfiles; registrar si hay problemas de compilación o versiones. Ejecutar `probar-emma.cmd` y verificaciones manuales tras cada fase.

### Protección de datos

Antes de modificar: copiar el directorio del proyecto y respaldar `%LOCALAPPDATA%\EMMA\emma.sqlite` **con los servicios detenidos**, o usar una copia SQLite consistente. No adjuntar bases reales ni credenciales a otro chat si no son necesarias. Conservar pruebas y notas del estado previo; no borrar datos de tareas o finanzas al rediseñar la UI.

## 9. Registro de continuidad para otro chat

### Estado a fecha del documento

- **Completado:** inspección del RAR, localización de módulos, definición del nuevo alcance, plan de ejecución.
- **No completado:** ediciones al código, test suite, build final, prueba Tailscale real, verificación desde Android.
- **Siguiente acción concreta:** **Fase 0** (respaldo y línea base), luego **Fase 1** (zorro); **no** implementar la antigua idea de caminar en bucle.

### Formulario breve para actualizar tras cada etapa

```text
FECHA Y HORA:
FASE / TAREA:
ESTADO: PENDIENTE | EN CURSO | COMPLETADA | BLOQUEADA
ARCHIVOS MODIFICADOS (ruta y propósito):
COMANDOS EJECUTADOS Y RESULTADO:
PRUEBAS PASADAS / FALLIDAS:
DECISIONES TOMADAS Y RAZÓN:
PROBLEMAS ABIERTOS:
PRÓXIMO PASO EXACTO:
VERSIÓN/COMMIT O HASH DEL NUEVO PAQUETE:
```

### Instrucción para copiar a un nuevo chat

> Quiero continuar mi proyecto **EMMA**. Adjunto el **RAR/ZIP actualizado** y el archivo **`EMMA_Plan_de_Implementacion_y_Continuidad.md`**. Tomá este plan versión 1.1 como fuente del alcance y leé el registro de continuidad. **No recuperar la lógica de caminar**. Revisá qué fases están marcadas como completadas, verificá los archivos reales y continuá desde el **próximo paso exacto**, sin repetir cambios existentes. Tras cada fase, actualizá el registro, anotá archivos/comandos/tests y entregá un nuevo paquete o un diff verificable. No asumas que Tailscale funciona hasta probarlo en Windows y Android.

**Recomendación para el relevo:** adjuntar siempre la **versión más reciente del código**, este plan y las notas de la última sesión. El documento, por sí solo, no permite reconstruir modificaciones hechas después.

## 10. Fuentes y límites de verificación

**Fuentes internas:** archivo `EMMA(2).rar`; `README.md`; `frontend/src/App.jsx`, `frontend/src/ZorroAnimado.jsx`, `frontend/src/index.css`, `frontend/src/zorro-animado.css`, `frontend/src/emma-chat-extras.css`, `frontend/vite.config.js`; `backend/habilidades.cjs`, `backend/catalogo-consciente.cjs`, `backend/guia-intenciones.cjs`, `backend/server.cjs`; scripts `.cmd`; especificación formal existente en `docs/`.

**Documentación externa oficial consultada (noviembre de 2026):**

- Tailscale Serve: https://tailscale.com/docs/features/tailscale-serve
- Comandos Tailscale Serve: https://tailscale.com/docs/reference/tailscale-cli/serve
- Habilitar HTTPS: https://tailscale.com/docs/how-to/set-up-https-certificates
- Vite, `server.host`, `allowedHosts` y `proxy`: https://vite.dev/config/server-options

**Pendiente de comprobación:** funcionamiento de la red/Tailscale en el equipo final, rendimiento de la interfaz en navegadores reales, y resultados de tests/build tras la implementación. Ninguna fase debe darse por terminada solo por haberse escrito en este documento.
