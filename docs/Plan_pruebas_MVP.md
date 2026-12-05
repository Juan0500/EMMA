# EMMA v1.0 - Plan de pruebas de aceptacion

Pruebas a ejecutar antes de la entrega universitaria. Marcar la fecha, resultado y evidencia.

| ID | Caso | Resultado esperado | Estado |
|---|---|---|---|
| CP-01 | Conversar en texto | Qwen responde en espanol | Pendiente de prueba final |
| CP-02 | Crear tarea y confirmar | Se guarda en SQLite | Pendiente de prueba final |
| CP-03 | Consultar tareas pendientes | Tarjetas correctas y respuesta rapida | Pendiente de prueba final |
| CP-04 | Completar tarea | Cambia su estado | Pendiente de prueba final |
| CP-05 | Consultar completadas | Lista correcta | Pendiente de prueba final |
| CP-06 | Registrar gasto incompleto | Solicita datos faltantes | Pendiente de prueba final |
| CP-07 | Corregir borrador y confirmar | Guarda valores corregidos una vez | Pendiente de prueba final |
| CP-08 | Cancelar gasto | No modifica saldo | Pendiente de prueba final |
| CP-09 | Corregir movimiento existente | Actualiza ID original con confirmacion | Pendiente de prueba final |
| CP-10 | Consultar saldo y movimientos | Se calculan desde SQLite | Pendiente de prueba final |
| CP-11 | Audio Android | Whisper Base transcribe e interpreta | Pendiente de prueba final |
| CP-12 | Lectura de respuesta | Piper habla en Android y PC | Pendiente de prueba final |
| CP-13 | Reiniciar servicios | Datos persisten | Pendiente de prueba final |
| CP-14 | Inicio simplificado | Arranca con iniciar-emma.cmd | Pendiente de prueba final |
| CP-15 | Acceso no autorizado | No se accede por IP LAN directa al puerto 5173 | Pendiente de prueba final |

## Evidencias sugeridas

- Captura escritorio y Android (con datos ficticios)
- Audio de demostracion o video breve (sin informacion privada)
- Captura de pruebas de confirmacion, correccion y cancelacion
- Captura de `probar-emma.cmd` con servicios disponibles
- Carpeta con codigo fuente y especificacion del proyecto

No marcar automaticamente los tests como completos por haber funcionado en sesiones anteriores. Se trata de una nueva validacion despues del cambio de configuracion.
