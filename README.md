# Mi Seart 💬✨

App de Android para chatear con personajes de IA usando **tu propia API key**.

- Crea personajes con foto, personalidad, escenario y primer mensaje.
- La foto del personaje es su avatar y el **fondo del chat**.
- API key de **cualquier IA**: OpenAI, Claude, Gemini, OpenRouter, DeepSeek, Groq, Mistral, xAI u otro servicio compatible con OpenAI.
- **Memoria persistente**: los chats y personajes se guardan en el teléfono, y la IA va resumiendo lo importante en una memoria de largo plazo que puedes editar.
- Respaldo: exporta/importa todo en un archivo.

## Descargar el APK
1. Ve a la pestaña **Actions** y espera a que termine "Compilar APK" (✅).
2. Descarga el APK desde **Releases** (a la derecha en la página principal del repo) o desde el *artifact* del workflow.
3. Instálalo en el teléfono (permite instalar apps desconocidas).

Cada push a `main` compila uno nuevo. El APK siempre va firmado con la misma clave (`debug.keystore`), así que al actualizar **no pierdes tus chats**.

## Estructura
- `www/` — la app (HTML/CSS/JS)
- `android-res/` — iconos (los genera `tools/make_icons.py`)
- `.github/workflows/build.yml` — compila el APK con Capacitor
