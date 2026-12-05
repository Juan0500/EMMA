# EMMA

Asistente personal local con backend Node.js/Express, SQLite y frontend React/Vite.

## Estabilización de PC

La matriz de funcionalidades, archivos modificados, pruebas e instrucciones de
demostración está en [ESTABILIZACION_PC_2026-11-23.md](docs/ESTABILIZACION_PC_2026-11-23.md).
Desde `/ayuda`, elegí **Iniciar demostración desde cero** para probar las funciones
con una base SQLite independiente. Terminá con **Finalizar y limpiar**.
Las integraciones externas están desactivadas durante la demostración.

## Evolución del proyecto

EMMA se desarrolló inicialmente en PC. La primera propuesta de acceso desde el
celular utilizaba Tailscale y dependía de mantener la laptop encendida. Después
se llevó el modelo al celular Android para eliminar esa dependencia. Las dos
versiones representan etapas de esa evolución; la autonomía de Android debe
evaluarse con la inferencia ejecutándose en el propio dispositivo.

En PC, la integración documental utiliza AnythingLLM y Ollama locales. Esta
integración no implica que esos servicios estén incorporados en Android.

La interfaz prioriza el chat y agrupa las herramientas en paneles de Habilidades
y Documentos. Desde Documentos se pueden cargar PDF, DOCX, TXT y Markdown de
hasta 10 MB y consultar los archivos del espacio local configurado.

## Ejecutar

1. Instalá dependencias con `npm ci` dentro de `backend` y `frontend` si todavía no existen.
2. Ejecutá `iniciar-emma.cmd` para iniciar Piper, backend y frontend.
3. Abrí `http://localhost:5173/`.

La base se crea automáticamente en `%LOCALAPPDATA%\EMMA\emma.sqlite`.

## Verificar implementación 22

Ejecutá `probar-emma.cmd`, o bien:

```powershell
cd backend
npm test
cd ..\frontend
npm run build
```

El flujo principal de la implementación 22 permite aclarar una frase desconocida,
elegir una habilidad, confirmar la operación y enseñar una expresión corregida sin
guardar los datos concretos de esa operación.
