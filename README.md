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

La web trae un botón para iniciar sesión con la **pantalla oficial de Instagram**. El acceso se renueva solo y no hay que copiar tokens. Podés conectar hasta 5 cuentas y cambiar entre ellas desde el menú de arriba a la derecha.

Requisitos:
- La cuenta de Instagram tiene que ser **profesional** (Empresa o Creador).
- Solo se pueden leer comentarios de **publicaciones de la cuenta conectada**. Para otras publicaciones, usá "Pegar comentarios".

### Configuración (una sola vez)

1. En **developers.facebook.com → Mis aplicaciones → tu app → Casos de uso**, agregá o personalizá el de **Instagram** ("Administrar mensajes y contenido en Instagram").
2. En **Permisos**, activá `instagram_business_basic` e `instagram_business_manage_comments`.
3. Entrá a **Configuración de la API con el inicio de sesión de Instagram**:
   - Copiá el **ID de la app de Instagram** y la **Clave secreta de la app de Instagram**. Son distintos de los de Facebook.
   - En **"Configurar el inicio de sesión para empresas"**, pegá esta **URL de redireccionamiento** y guardá:
     ```
     https://TU-DOMINIO.vercel.app/api/auth/callback
     ```
     La web te muestra la URL exacta para copiar mientras falte configurarla.
4. En **Vercel → Settings → Environment Variables**, cargá estas dos variables y hacé **Redeploy**:
   ```
   IG_APP_ID=<ID de la app de Instagram>
   IG_APP_SECRET=<clave secreta de la app de Instagram>
   ```
5. Mientras la app de Meta esté en **modo desarrollo**, solo pueden conectarse las cuentas que tengan un rol en la app:
   - Andá a **Roles de la app → Evaluadores de Instagram** y agregá cada cuenta.
   - Aceptá la invitación desde instagram.com → **Configuración → Apps y sitios web → Invitaciones de evaluador**.

Listo: tocás **Conectar con Instagram**, iniciás sesión y ya podés cargar publicaciones.

### Cómo funciona por dentro

- El token de cada cuenta se guarda **cifrado** en una cookie de tu navegador. Nadie más que vos lo puede usar, ni siquiera otra persona que entre a la web.
- Cada vez que abrís la web, los tokens con más de 7 días se renuevan solos por otros 60.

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
app/api/session/route.ts  cuentas conectadas, cambio de cuenta, salir, renovación de tokens
lib/instagram.ts          llamadas a la API de Meta (solo en el servidor, el token no se expone)
lib/igauth.ts             login con Instagram y renovación de tokens
lib/session.ts            cookie cifrada con las cuentas conectadas
components/account.tsx    botón de conexión y menú de cuentas
lib/rules.ts              filtros, sorteo y parseo de links y del modo manual
components/controls.tsx   switch, contador y campo de etiquetas
```
