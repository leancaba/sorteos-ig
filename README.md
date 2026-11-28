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

## 2. Conectar Instagram (API oficial de Meta)

La API oficial **solo permite leer los comentarios de publicaciones de tu propia cuenta**. La cuenta tiene que ser **Empresa o Creador**. Para posts de otras cuentas, usá el modo "Pegar comentarios".

### Opción A: Instagram API with Instagram Login (la más simple)

1. Entrá a https://developers.facebook.com, creá una app de tipo **Business** y agregá el producto **Instagram → API setup with Instagram login**.
2. En **Generate access tokens**, agregá tu cuenta de Instagram y generá el token. Necesita los permisos `instagram_business_basic` e `instagram_business_manage_comments`.
3. En Vercel, cargá estas variables:

```
IG_ACCESS_TOKEN=<el token>
IG_GRAPH_HOST=graph.instagram.com
```

`IG_USER_ID` puede quedar vacío; en ese caso se usa `me`.

### Opción B: Instagram conectado a una Página de Facebook

1. Creá una app de tipo Business en developers.facebook.com.
2. En el **Graph API Explorer**, generá un token de usuario con estos permisos: `instagram_basic`, `instagram_manage_comments`, `pages_show_list` y `pages_read_engagement`.
3. Pasalo a token de larga duración (60 días) con el **Access Token Debugger → Extend**. Si querés uno que no venza, usá un **System User** desde el Business Manager.
4. Buscá el ID de la cuenta de Instagram con `GET /me/accounts?fields=instagram_business_account`.
5. En Vercel, cargá estas variables:

```
IG_ACCESS_TOKEN=<el token>
IG_USER_ID=<id numérico de la cuenta de IG>
```

> Los tokens de larga duración vencen a los 60 días. Cuando la app muestre "El token venció", generá uno nuevo y actualizalo en **Vercel → Settings → Environment Variables**. Después hacé un redeploy.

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
app/api/status/route.ts   indica si Instagram está configurado
lib/instagram.ts          llamadas a la API de Meta (solo en el servidor, el token no se expone)
lib/rules.ts              filtros, sorteo y parseo de links y del modo manual
components/controls.tsx   switch, contador y campo de etiquetas
```
