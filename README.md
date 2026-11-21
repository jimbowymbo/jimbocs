# Jimbo Cocktail Society 🍸

Colección personal de cócteles (fichas, historia, "mi despensa", notas de cata) con
perfiles de usuario y sincronización en Firebase Realtime Database.

## Novedades de la v2

- **Entorno moderno**: Vite en lugar de terser/clean-css a mano; Firebase y el resto
  de dependencias vienen de npm (ya no de CDNs). `dist/` ya no se sube al repo: lo
  genera GitHub Actions en cada push a `main`.
- **Cuatro temas** seleccionables en ⚙ → Vista: *Clásico*, *Speakeasy*, *Aperitivo* y *Neón*.
- **Tres estilos de imagen** para los cócteles sin foto: *Ilustración* (copa dibujada
  según el tipo de copa, con el color de sus ingredientes y su guarnición), *Emoji* y
  *Tipográfico*. Las fotos que subas siguen teniendo prioridad.
- **Modo demo** sin red ni Firebase, con un muestrario flotante para comparar temas.
- Interfaz renovada: cabecera translúcida, tarjetas, hojas inferiores en móvil,
  `Esc` cierra ventanas, foco visible, respeta "reducir movimiento".

## Estructura

```
index.html               ← entrada de Vite
vite.config.js
src/
  css/styles.css         ← todos los temas (variables por [data-theme])
  js/app.js              ← lógica de la app
  js/data.js             ← los 130 cócteles semilla
  js/art.js              ← imágenes generadas (ilustración / emoji / tipográfico)
  js/themes.js           ← lista de temas
  js/demo/               ← sustitutos de Firebase y muestrario (solo modo demo)
.github/workflows/deploy.yml ← build + despliegue en GitHub Pages
```

## Uso

Requiere Node.js 20.19+ o 22.12+.

```bash
npm install
npm run dev          # app real (Firebase) en http://localhost:5173
npm run demo         # demo local sin Firebase: entra sola como usuario "demo"
npm run build        # genera dist/ para producción
npm run preview      # sirve dist/ en local
```

## Despliegue en GitHub Pages (una sola vez)

1. En el repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Haz push a `main`. El workflow `Deploy a GitHub Pages` compila y publica.

Ya no hay que ejecutar `npm run build` ni subir `dist/` a mano.

## Seguridad: pendiente importante

La autenticación actual (usuario + PIN de 4 dígitos con SHA-256 guardado en la base
de datos, y límite de intentos controlado desde el navegador) **no protege los datos**:
cualquiera que lea `jimbo_users` puede probar los 10.000 PIN posibles sin conexión, y
el límite de intentos se puede saltar. La protección real debe venir de **Firebase
Authentication + Reglas de seguridad** de la Realtime Database. Ver `docs/REVISION.md`.
