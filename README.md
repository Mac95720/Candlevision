# CandleVision v1.2.1

Predictor de velas japonesas y acción del precio exclusivo para opciones binarias y digitales (sin margen/apalancamiento).

- **Propietario / Diseñador:** Marco Carvacho
- **Fecha:** 31/12/2026
- **Versión:** 1.2.1

## Novedades v1.2.1
- Revisión completa de IDs entre `index.html` y `app.js` (0 discrepancias).
- Validación de `manifest.webmanifest` como JSON válido.
- `sw.js` con `ignoreSearch: true`, soporte `SKIP_WAITING` y limpieza estricta de cachés anteriores.
- Registro del Service Worker con `{ updateViaCache: 'none' }` y cache-busting `?v=1.2.1` en `styles.css`, `app.js` y `engine.js`.
- Protección `try/catch` al leer estadísticas desde `localStorage`.
