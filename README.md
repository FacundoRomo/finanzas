# Finanzas

Aplicación web progresiva (PWA) para registrar ingresos y egresos personales de forma simple y **100 % sin conexión**. Todos los datos se almacenan únicamente en el dispositivo (IndexedDB), sin servidor ni cuentas externas.

**Demo en producción:** https://facundoromo.github.io/finanzas/

## Stack

- **Preact 11** + **TypeScript 7**
- **Vite 8** + **`vite-plugin-pwa` 2** (Workbox)
- **`lucide-preact`** para íconos
- **CSS puro** con variables de tema (automático, claro y oscuro)
- **Vitest** para pruebas unitarias

## Comandos locales

```bash
npm ci              # Instala las dependencias exactas del lockfile
npm run dev         # Servidor de desarrollo con recarga en vivo
npm run typecheck   # Chequeo de tipos con TypeScript
npm test            # Ejecuta las pruebas unitarias (Vitest)
npm run build       # Typecheck + build de producción en dist/
npm run preview     # Sirve dist/ para probar la build y el Service Worker
npm run icons       # Regenera los íconos PNG/SVG en public/
```

## Probar e instalar la PWA

- **En local:** el Service Worker y el manifest se generan al compilar. Ejecutá:
  ```bash
  npm run build && npm run preview
  ```
  Abrí la URL de `localhost` en el navegador (los Service Workers requieren `localhost` o **HTTPS**; una IP local por HTTP no permite instalar la app).
- **En celular (Android, iPhone o iPad):** al abrir la app desde el navegador aparece un botón **Instalar** directamente en **Inicio** (y siempre disponible en **Ajustes → Aplicación**). Si el navegador admite instalación directa se abre el diálogo nativo; si no (por ejemplo Safari en iOS, Firefox o un navegador interno), se muestra una guía paso a paso.

### Funcionalidades PWA incluidas

- Uso offline completo con precache automático de recursos y aviso al quedar lista sin conexión.
- Detección de nuevas versiones (`registerType: 'prompt'`) con banner discreto para actualizar sin perder el control y chequeo al volver a la pestaña.
- Acceso directo (`?nuevo=1`) en el ícono instalado para abrir directamente la hoja de nuevo movimiento.
- Exportación/importación de backup en `.json`, exportación a Excel (`.xlsx`) de 3 hojas e importación desde `.xlsx` o `.csv` con detección/ajuste de columnas y opción de sumar o reemplazar datos.

## Despliegue automático

El workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) ejecuta `npm test` y `npm run build` en cada `push` y `pull_request` sobre `main`. Al fusionarse cambios en `main`, publica `dist/` automáticamente en GitHub Pages.
