# Revisión de Jimbo Cocktails (noviembre 2026)

## Corregido en esta versión

| Problema | Impacto | Solución |
|---|---|---|
| `sanitize()` usaba DOMPurify con `ALLOWED_TAGS:[]`, que quita etiquetas pero **no escapa comillas**; el resultado se metía en atributos (`src="…"`, `value="…"`). | XSS almacenado: una URL de imagen manipulada en `jimbo_cocktails` (compartido entre todos los usuarios) podía ejecutar código en el navegador de cualquiera. | Escapado HTML completo (incluidas `"` y `'`) en todos los casos. DOMPurify eliminado. |
| Las notas de cata se guardaban en Firebase **en cada pulsación** (`oninput`). | Decenas de escrituras por frase. | Guardado 700 ms después de dejar de escribir. |
| El temporizador de sesión se reiniciaba en **cada `mousemove`**. | Trabajo inútil continuo. | Como mucho una vez cada 5 s. |
| `loadHistoria()` llamaba a la API de Anthropic desde el navegador sin clave. | En GitHub Pages fallaba siempre. | Se muestra la historia guardada o una invitación a escribirla. |
| `<body>` duplicado en `index.html`. | HTML inválido. | Corregido. |
| El quiz decía "Puedes preparar esta noche" aunque la despensa estuviera vacía. | Mensaje falso. | El texto depende de si de verdad puedes prepararlos. |
| Las tarjetas eran `div` con `onclick`. | No se podían usar con teclado. | Ahora son `button`; `Esc` cierra modales. |
| `dist/` versionado a mano + Firebase 9.22 desde CDN. | Builds desincronizados, dependencias viejas. | Vite + npm + GitHub Actions. |

## Pendiente (no tocado: cambia datos o reglas en Firebase)

1. ✅ *Resuelto en la rama `seguridad-auth` (Firebase Auth + reglas).* **Autenticación débil.** El PIN de 4 dígitos se guarda como
   SHA-256 sin sal en `jimbo_users`, legible desde el cliente: se revierte probando
   10.000 valores. El límite de intentos se guarda en la propia base de datos y lo
   escribe el navegador, así que se puede borrar. "Recordar dispositivo" guarda ese
   hash, que funciona como contraseña. → Migrar a **Firebase Authentication** (correo
   o enlace mágico, o Auth anónima + PIN como bloqueo local) y escribir **Reglas** que
   limiten `jimbo_data/$uid` a su dueño.
2. ⚠️ *Parcial: ahora exige sesión y valida la URL de la imagen, pero cualquier usuario con sesión sigue pudiendo editar los IBA para todos.* **Ediciones compartidas sin control.** Cualquier usuario puede sobrescribir
   cualquier cóctel IBA para todos (`jimbo_cocktails/{id}`). → Guardar ediciones por
   usuario o limitar la escritura con Reglas.
3. **Fotos en base64 dentro de la Realtime Database.** Una foto de móvil son varios MB
   por nodo y se descarga entera al cargar los overrides. → Firebase Storage o
   redimensionar en el navegador antes de guardar.
4. **Fotos de muestra equivocadas en `data.js`.** Al menos *Espresso Martini* (una
   persona haciendo yoga) y *Whiskey Sour* (copas de vino en un bar) no corresponden.
5. **Datos**: el README hablaba de "130 cócteles IBA", pero la categoría *Nueva Era*
   incluye creaciones de Anders Erickson que no son IBA.
6. `npm audit` avisa de `@grpc/grpc-js` vía Firestore; la app no usa Firestore y ese
   código no llega al navegador, pero conviene actualizar Firebase cuando salga el arreglo.
