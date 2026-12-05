# EMMA — implementación realizada y guía de continuidad

**Estado:** código modificado y verificaciones de lógica/backend satisfactorias; pendiente la validación de compilación y uso real en Windows y celular.  
**Fecha de registro:** 3 de noviembre de 2026 (Uruguay).  
**Paquete:** `EMMA_Mejorada_Tailscale_Chat_2026-11-03.zip`.

## 1. Instrucción definitiva del usuario

**NO implementar ni recuperar** el movimiento automático del zorro. La solicitud inicial de repetir el video de caminar fue expresamente cancelada. El objetivo actual es:

1. Zorro fijo en una posición inicial y arrastrable con ratón/dedo, con posición guardada en ese navegador.
2. Mantener reposo, saludo, felicidad y pensamiento. **Pensamiento en bucle hasta obtener respuesta** de `/api/chat` (o hasta un error de comunicación).
3. Pantalla centrada en el chat, reduciendo el espacio ocupado por cabecera, bienvenida y controles.
4. Consulta de habilidades en **una tarjeta** con categorías desplegables, no muchas tarjetas sueltas.
5. Menú **Acciones** con todas las 10 habilidades del catálogo, categorías desplegables, opciones por clic y formularios donde corresponde.
6. Acceder desde el celular, usando otra red, por **Tailscale Serve privado con HTTPS**; sin publicar el backend en Internet.
7. Documentación reproducible para continuar en otro chat sin perder lo hecho.

## 2. Cambios implementados

| Área | Archivo(s) principales | Estado y comportamiento |
|---|---|---|
| Zorro | `frontend/src/ZorroAnimado.jsx`, `frontend/src/zorro-animado.css` | **Hecho**. Eliminada la lógica de paseo/trayectorias. Flotante fijo con arrastre Pointer Events, límites de pantalla, posición y tamaño persistidos en `localStorage`. Pensar y reposo usan `loop`. El video `emma-zorro-caminando.webm` se eliminó del paquete. |
| Espera de respuesta | `frontend/src/App.jsx` | **Hecho**. `esperandoModelo` se activa durante la petición `/api/chat` y finaliza al recibir datos o producirse un error. La instancia del zorro permanece montada al navegar por el historial. |
| Chat prioritario | `frontend/src/emma-layout.css`, `frontend/src/App.jsx` | **Hecho en código**. Cabecera, bienvenida y pie compactos, contenido de mensajes con `flex: 1`, adaptación vertical y horizontal móvil. **Pendiente validación visual en dispositivo real.** |
| Habilidades | `frontend/src/App.jsx`, `frontend/src/emma-layout.css` | **Hecho**. `ResultCard` con `kind: skills` crea una tarjeta unificada, categorías y habilidades en secciones `<details>`. |
| Acciones rápidas | `frontend/src/AccionesRapidas.jsx`, `frontend/src/action-registry.js`, `frontend/src/acciones-rapidas.css` | **Hecho**. Menú jerárquico por organización, finanzas, memoria, conversación, voz y personalización. Cubre las 10 habilidades del backend más accesos de perfil/rutinas. |
| Formularios seguros | `backend/server.cjs`, `backend/task-dialog.cjs`, `backend/chat-history.cjs`, `frontend/src/App.jsx` | **Hecho**. Nuevo POST `/api/acciones-rapidas`. Validación de campos en cliente y servidor, borradores de tareas/finanzas que pasan por la confirmación ya existente; historial persistente de esas interacciones. No hay escrituras de tarea/finanzas desde el propio endpoint de acciones. |
| Móvil privado | `backend/server.cjs`, `iniciar-emma.cmd`, `configurar-tailscale.cmd`, `GUIA_TAILSCALE.md` | **Preparado**. Express entrega `frontend/dist` y `/api/*` desde `127.0.0.1:3001`; script de Windows solicita autorización antes de `tailscale serve --bg 3001`. **Falta ejecutar y probar Serve en el equipo real.** |
| Comprobaciones | `backend/tests/emma-22.test.cjs`, `frontend/src/action-registry.test.mjs`, `verificar-mejoras.cmd` | Prueba vieja del paseo sustituida por la especificación actual; pruebas nuevas del registro/validadores; script de comprobación Windows. |

La base de datos de usuario se mantiene en la ruta ya existente de EMMA, **sin migración**. No hay ninguna base de datos incluida en el ZIP.

## 3. Pruebas ejecutadas en este entorno

- `cd backend && npm test`: **196/196 pasan** después de los cambios.
- `cd frontend && node --test src/action-registry.test.mjs`: **4/4 pasan**.
- Los tres componentes JSX modificados (`App.jsx`, `ZorroAnimado.jsx`, `AccionesRapidas.jsx`) se parsearon/transpilaron sin errores con TypeScript.
- Prueba HTTP manual iniciando `node backend/server.cjs`: `/api/health` devuelve 200; las acciones estructuradas de crear tarea, gasto, ingreso y saldo inicial devuelven un borrador `pending`; al llamar a `/api/operation` con `cancelar`, se libera el borrador sin guardar; consultas de fecha y números inexistentes responden correctamente; acciones y montos inválidos se rechazan. **No se confirmó ninguna operación de prueba**.
- Prueba de publicación web con `frontend/dist/index.html` temporal: `/` responde HTML (200), la navegación de SPA responde HTML (200) y una ruta `/api` inexistente responde JSON (404); se retiró el archivo temporal después de la prueba.
- **No se pudo finalizar `npm run build` en Linux:** las dependencias empaquetadas en el RAR eran nativas de Windows (falta el binario Linux de Rolldown). Esto **no significa que compile o deje de compilar en Windows**; falta comprobarlo en tu PC usando `npm ci`.
- No se probó el diseño en navegador real, ni arrastre en Android/iOS, ni voz/micrófono, ni acceso a través de Tailscale: requieren ejecución en tus dispositivos.

## 4. Primer inicio recomendado en la computadora del usuario

1. Descomprimir el ZIP en una **carpeta nueva**. No sobrescribir tu instalación original sin realizar un respaldo.
2. Instalar Node.js compatible con el proyecto y las dependencias desde PowerShell/Terminal de Windows:
   ```powershell
   cd .\EMMA\backend
   npm ci
   cd ..\frontend
   npm ci
   ```
3. Desde la carpeta raíz `EMMA`, ejecutar `verificar-mejoras.cmd`, que prueba backend, registro del menú y compilación del frontend.
4. Comprobar que están instalados los motores locales exigidos por `iniciar-emma.cmd`: Piper, Whisper, FFmpeg y Ollama con `qwen2.5:1.5b`.
5. Ejecutar `iniciar-emma.cmd` y abrir `http://127.0.0.1:3001/` (ya no hace falta Vite dev en el uso normal). Probar también `http://127.0.0.1:3001/api/health`.
6. Verificar el zorro (arrastre, persistencia al refrescar, estados) y los menús; probar formularios con una operación descartada con **Cancelar**.
7. Instalar/configurar Tailscale en PC y teléfono, ambos en la misma **tailnet**; habilitar MagicDNS/HTTPS; ejecutar `configurar-tailscale.cmd`. Copiar **la URL HTTPS real** desde `tailscale serve status` y abrirla con datos móviles y VPN activa. Detalles: `GUIA_TAILSCALE.md`.

> Evitar `tailscale funnel`, el reenvío de puertos del router y el binding público `0.0.0.0`. Tailscale Serve solo da acceso a los integrantes autorizados de la tailnet. EMMA no implementa autenticación de usuario propia: no compartas ese acceso con personas que no deban ver tus datos.

## 5. Lista de aceptación pendiente en Windows/móvil

- [ ] En Windows: `npm ci` en ambas carpetas sin errores de dependencias nativas.
- [ ] `verificar-mejoras.cmd` termina con todas las verificaciones satisfechas.
- [ ] `http://127.0.0.1:3001/` muestra el chat y `/api/health` responde correctamente.
- [ ] Zorro fijo al iniciar, sin caminar ni seguir trayectorias; arrastrar con ratón y recargar conserva la posición.
- [ ] Zorro se anima **pensando repetidamente** durante una respuesta lenta del modelo y vuelve a reposo cuando termina.
- [ ] Saludo, felicidad y reposo se siguen viendo.
- [ ] Pantalla estrecha y pantalla horizontal: el chat conserva la mayor parte de la altura útil sin tapar controles.
- [ ] La pregunta «¿Qué habilidades tiene EMMA?» genera una sola tarjeta agrupada.
- [ ] Acciones > cada habilidad puede desplegarse; probar consulta de tareas, crear tarea, finanzas y cambio de perfiles por clics.
- [ ] Ningún gasto/ingreso/tarea se escribe antes del botón **Confirmar**; **Cancelar** conserva la base de datos anterior.
- [ ] Tailscale Serve da URL HTTPS privada; abre chat y API desde el móvil **con Wi-Fi apagado**.
- [ ] Micrófono móvil (permisos HTTPS), voz de Piper, audio Whisper y streaming de contenido funcionan según las capacidades preexistentes.
- [ ] Probar rotación de pantalla, teclado móvil, ventana pequeña, reducción de movimiento y pérdidas de conectividad.

## 6. Si algo falla: dónde empezar

| Síntoma | Qué revisar |
|---|---|
| Vite/Rolldown/Oxlint falla al compilar en Windows | Reinstalar dentro de `frontend` con `npm ci` usando Windows; nunca copiar `node_modules` desde otro sistema operativo. Validar versión de Node.js. |
| La web responde «compilá frontend» | Falta `frontend/dist/index.html`: ejecutar `cd frontend && npm run build`. |
| `api/health` no responde | `backend` no está ejecutándose; revisar logs de `npm start` y que esté libre el puerto 3001. |
| El teléfono no conecta | Revisar Tailscale en ambos dispositivos, estado de Serve y nombre HTTPS real; verificar políticas de acceso y que el PC no suspendió. |
| El móvil no permite micrófono | Asegurar HTTPS `.ts.net`, permiso de micrófono y soporte de MediaRecorder. |
| El zorro se congela durante «pensando» | `ZorroAnimado.jsx`, propiedad `loop={animacion === 'pensando' ...}`, estado `esperandoModelo` de `App.jsx`; revisar el evento `onError` del video. |
| Formulario no crea borrador | `action-registry.js` para datos, `AccionesRapidas.jsx` para envío, `POST /api/acciones-rapidas` en `backend/server.cjs`; comprobar si hay otra operación pendiente. |
| Historial vacío | `backend/chat-history.cjs` y archivo SQLite de EMMA en `%LOCALAPPDATA%\EMMA\emma.sqlite`. No borrar la BD. |

## 7. Cómo retomar en otro chat (copiar este texto)

> Tengo un proyecto EMMA (React/Vite, Node/Express, SQLite, Qwen/Ollama y voz Piper/Whisper). Adjunto el ZIP `EMMA_Mejorada_Tailscale_Chat_2026-11-03.zip` y el archivo `IMPLEMENTACION_Y_CONTINUIDAD.md`. Ya se modificó el código: zorro **SIN caminar** ni trayectorias, estático y arrastrable, animación pensando en bucle durante `/api/chat`; chat ampliado; habilidades agrupadas en una tarjeta; menú jerárquico de todas las habilidades; POST `/api/acciones-rapidas` con las confirmaciones existentes; Express sirve frontend + API local `127.0.0.1:3001`; Tailscale Serve privado por HTTPS preparado con scripts. Verificados: 196 tests backend, 4 frontend y pruebas HTTP de borradores/cancelación. **Todavía hay que compilar en Windows y probar con Tailscale/Android reales.** Revisá esta guía y retomá desde el primer ítem no verificado. No restaures la lógica de caminar y no saltees las confirmaciones financieras.

## 8. Registro de continuidad

| Fecha | Fase | Resultado | Pendiente |
|---|---|---|---|
| 2026-11-03 | Auditoría del RAR y planificación | Completado | — |
| 2026-11-03 | Eliminación del paseo y videos de caminar | Completado en fuente | Validar navegador/arrastre |
| 2026-11-03 | Chat + tarjeta de habilidades + menú | Completado en fuente | Revisión visual Windows/móvil |
| 2026-11-03 | Formularios y confirmaciones | Pruebas backend y HTTP OK | Verificación operativa en PC |
| 2026-11-03 | Servidor unificado + Tailscale Serve | Preparado en scripts | Activar en PC y comprobar acceso móvil externo |
| 2026-11-03 | Suite de regresión | 196 backend + 4 frontend OK | `npm run build` y prueba de interfaz en Windows |

**Importante:** la copia original subida como `EMMA(2).rar` no fue modificada. Este ZIP contiene el código mejorado para instalar/probar.
