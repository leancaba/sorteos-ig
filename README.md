# Sorteos IG

App web para sortear entre los comentarios de una publicación o reel de Instagram.

- Sin límite de comentarios (los trae todos, página por página)
- 1 ganador + de 0 a 5 suplentes en orden
- Filtro de usuarios duplicados (1 chance por persona)
- Ignora comentarios repetidos (copiar y pegar)
- Respuesta correcta o palabras obligatorias ("alguna" o "todas"), sin importar mayúsculas ni acentos
- Palabras excluidas (por ejemplo, las respuestas incorrectas)
- Menciones mínimas (@amigos)
- Excluir cuentas (la cuenta dueña del post se excluye sola)
- Incluir o no las respuestas a comentarios
- Lista de participantes válidos y excluidos (con el motivo) + exportar a CSV
- Copiar el resultado y ver el historial de sorteos (se guarda en el navegador)
- Botón **"Conectar con Instagram"** con varias cuentas
- Modo **"Pegar comentarios"**, que funciona sin conectar Instagram

Stack: Next.js 15 (App Router) + TypeScript. No usa base de datos.

---

## 1. Subirlo a GitHub y Vercel

```bash
git init
git add .
git commit -m "Sorteos IG"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/sorteos-ig.git
git push -u origin main
```

En Vercel, andá a **Add New → Project**, importá el repo y cargá las variables de entorno del paso 2. Después hacé el deploy.

Para correrlo en tu computadora:

```bash
npm install
cp .env.example .env.local   # completá las variables
npm run dev
```

---

## 2. Conectar Instagram (botón "Conectar con Instagram")

La web usa el login oficial de Meta, **"Instagram API with Unified login"**. Es el único que Meta ofrece a las apps nuevas desde fines de octubre de 2026. Podés entrar con tu usuario de Instagram o de Facebook, elegir una o varias cuentas de Instagram, y el acceso **no vence**.

Requisitos:
- Las cuentas de Instagram tienen que ser **profesionales** (Empresa o Creador) y estar en tu **portfolio comercial** (Business Manager).
- Solo se pueden leer comentarios de **publicaciones de las cuentas conectadas**. Para otras publicaciones, usá "Pegar comentarios".

### Configuración (una sola vez)

1. En **developers.facebook.com → tu app → Casos de uso → API de Instagram → Personalizar**, entrá a **API setup with Unified login**.
2. En **"1. Configura tu aplicación"**, tocá **Crear nueva configuración** y completala así:
   - **Variación de inicio de sesión:** General.
   - **Identificador de acceso:** Identificador de acceso de usuario del sistema (SUAT).
   - **Caducidad:** Nunca.
   - **Activos:** cuentas de Instagram.
   - **Permisos:** `instagram_basic` e `instagram_manage_comments`. Son los únicos que necesita la web; si vienen otros agregados, se pueden quitar.

   Guardala y copiá el **ID de configuración**: es `META_CONFIG_ID`.
3. En la misma página, en **URL de redirección → Registrar una nueva URL de redirección**, agregá:
   ```
   https://TU-DOMINIO.vercel.app/api/auth/callback
   ```
   Mientras falte configurarla, la web te muestra la URL exacta con un botón para copiarla.
4. En **Configuración de la app → Básica**, copiá el **Identificador de la app** y la **Clave secreta de la app**. Son los de la app de **Meta/Facebook**, no los de Instagram.
5. En **Vercel → Settings → Environment Variables**, cargá estas variables y hacé **Redeploy**:
   ```
   META_APP_ID=<Identificador de la app>          (modo normal)
   META_APP_SECRET=<Clave secreta de la app>      (modo secreto)
   META_CONFIG_ID=<ID de la configuración>        (modo normal)
   ```

Listo: tocás **Conectar con Instagram**, iniciás sesión, elegís las cuentas y ya podés cargar publicaciones.

### Cómo funciona por dentro

- El token de cada cuenta se guarda **cifrado** en una cookie de tu navegador. Nadie más que vos lo puede usar, ni siquiera otra persona que entre a la web.
- Si un acceso deja de funcionar (por ejemplo, si quitás la app desde la configuración del negocio), tocá "Salir" en esa cuenta y volvé a conectarla.

### Alternativa sin botón (token fijo)

Si preferís no usar el botón, podés cargar un token fijo en `IG_ACCESS_TOKEN`. También necesitás `IG_GRAPH_HOST` y, en algunos casos, `IG_USER_ID`. En ese caso la web usa siempre esa cuenta, aunque nadie haya iniciado sesión. Mirá `.env.example`.

---

## 3. Cómo se sortea

1. Se aplican los filtros en orden cronológico. Si una persona comenta varias veces, cuenta su primer comentario válido.
2. Se mezclan todas las participaciones válidas con Fisher–Yates usando `crypto.getRandomValues` (aleatoriedad criptográfica y sin sesgo).
3. Se toman los primeros usuarios **distintos**: el primero es el ganador y los siguientes, los suplentes en orden. Una persona nunca puede salir dos veces.

Si desactivás "Filtrar usuarios duplicados", cada comentario válido es una chance más para esa persona. Igual no puede salir dos veces.

## Estructura

```
app/page.tsx              interfaz
app/api/media/route.ts    busca la publicación a partir del link
app/api/comments/route.ts trae una página de comentarios (el navegador pide todas)
app/api/auth/*            login con Instagram (inicio y retorno)
app/api/session/route.ts  cuentas conectadas, cambio de cuenta, salir
lib/instagram.ts          llamadas a la API de Meta (solo en el servidor, el token no se expone)
lib/igauth.ts             login con Meta (Unified login)
lib/session.ts            cookie cifrada con las cuentas conectadas
components/account.tsx    botón de conexión y menú de cuentas
lib/rules.ts              filtros, sorteo y parseo de links y del modo manual
components/controls.tsx   switch, contador y campo de etiquetas
```
