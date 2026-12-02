#!/usr/bin/env bun
/**
 * A phone-sized editor for the posts in src/content/blog.
 *
 *   bun run edit                     binds to the Tailscale address when there is one
 *   bun run edit --host 127.0.0.1    for use behind `tailscale serve`
 *   bun run edit --port 4322
 *
 * The URL to open is printed at startup and carries the access token, kept in
 * $XDG_STATE_HOME/blog-editor/token. The server binds to the tailnet, or to
 * 127.0.0.1, and nothing public unless you pass --host 0.0.0.0 yourself.
 *
 * "Save" writes the file back to src/content/blog and nothing else. Committing
 * and pushing are left to you.
 */

import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const BLOG = join(ROOT, "src/content/blog")
const SLUG = /^[a-z0-9][a-z0-9-]*$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

interface Post {
  slug: string
  title: string
  description: string
  createdAt: string
  updatedAt: string
  tags: Array<string>
  titleSuffix: boolean
  published: boolean
  body: string
}

type Value = string | Array<string> | boolean

function unquote(raw: string): string {
  if (raw.length > 1 && raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw) as string
    } catch {
      return raw.slice(1, -1)
    }
  }

  if (raw.length > 1 && raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1)

  return raw
}

function scalar(raw: string): Value {
  if (raw === "true") return true
  if (raw === "false") return false

  if (raw.startsWith("[") && raw.endsWith("]")) {
    const inner = raw.slice(1, -1).trim()
    return inner ? inner.split(",").map((item) => unquote(item.trim())) : []
  }

  return unquote(raw)
}

function frontmatter(source: string): { data: Map<string, Value>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source)
  if (!match) throw new Error("No frontmatter block")

  const data = new Map<string, Value>()
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(":")
    if (at < 1) continue
    data.set(line.slice(0, at).trim(), scalar(line.slice(at + 1).trim()))
  }

  return { data, body: source.slice(match[0].length) }
}

function text(value: Value | undefined, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

function postPath(slug: string): string {
  return join(BLOG, slug, "index.md")
}

function parsePost(slug: string, source: string): Post {
  const { data, body } = frontmatter(source)
  const tags = data.get("tags")

  return {
    slug,
    title: text(data.get("title")),
    description: text(data.get("description")),
    createdAt: text(data.get("createdAt")),
    updatedAt: text(data.get("updatedAt")),
    tags: Array.isArray(tags) ? tags : [],
    titleSuffix: data.get("titleSuffix") === true,
    published: data.get("published") === true,
    body,
  }
}

async function readPost(slug: string): Promise<Post> {
  if (!SLUG.test(slug)) throw new Error(`Not a post slug: ${slug}`)
  return parsePost(slug, await Bun.file(postPath(slug)).text())
}

async function listPosts(): Promise<Array<Post>> {
  const slugs = new Set<string>()

  for (const file of new Bun.Glob("**/*.md").scanSync({ cwd: BLOG })) {
    slugs.add(file.replace(/\/index\.md$/, "").replace(/\.md$/, ""))
  }

  const posts = await Promise.all([...slugs].map((slug) => readPost(slug)))
  return posts.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

function serialize(post: Post): string {
  const lines = [
    "---",
    `title: ${JSON.stringify(post.title)}`,
    `description: ${JSON.stringify(post.description)}`,
    `createdAt: ${JSON.stringify(post.createdAt)}`,
  ]

  if (post.updatedAt) lines.push(`updatedAt: ${JSON.stringify(post.updatedAt)}`)
  if (post.tags.length > 0) {
    lines.push(`tags: [${post.tags.map((tag) => JSON.stringify(tag)).join(", ")}]`)
  }
  if (post.titleSuffix) lines.push("titleSuffix: true")
  lines.push(`published: ${post.published}`)

  return `${lines.join("\n")}\n---\n\n${post.body.trim()}\n`
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

function uniqueSlug(base: string): string {
  let slug = base
  let count = 2

  while (existsSync(postPath(slug))) {
    slug = `${base}-${count}`
    count += 1
  }

  return slug
}

function today(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${now.getFullYear()}-${month}-${day}`
}

function blankPost(): Post {
  return {
    slug: "",
    title: "",
    description: "",
    createdAt: today(),
    updatedAt: "",
    tags: [],
    titleSuffix: false,
    published: false,
    body: "",
  }
}

function draftFromForm(form: FormData, base: Post): { post: Post; error: string } {
  const field = (name: string): string => String(form.get(name) ?? "").trim()
  const tags = field("tags")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)

  const post: Post = {
    ...base,
    title: field("title"),
    description: field("description"),
    createdAt: field("createdAt"),
    updatedAt: field("updatedAt"),
    tags,
    published: form.get("published") !== null,
    body: String(form.get("body") ?? ""),
  }

  if (!post.title) return { post, error: "A title is required." }
  if (!post.description) return { post, error: "A description is required." }
  if (!DAY.test(post.createdAt)) return { post, error: "Created must be YYYY-MM-DD." }
  if (post.updatedAt && !DAY.test(post.updatedAt)) {
    return { post, error: "Updated is either empty or YYYY-MM-DD." }
  }
  if (!post.body.trim()) return { post, error: "The body is empty." }

  return { post, error: "" }
}

async function writePost(post: Post): Promise<void> {
  mkdirSync(join(BLOG, post.slug), { recursive: true })
  await Bun.write(postPath(post.slug), serialize(post))
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

const CSS = `
:root {
  color-scheme: light dark;
  --bg: light-dark(#fcfcfc, #111111);
  --bg-1: light-dark(#f2f2f2, #1a1a1a);
  --fg: light-dark(#111111, #ededed);
  --fg-1: light-dark(#575757, #a3a3a3);
  --line: light-dark(#cfcfcf, #333333);
}
* { box-sizing: border-box; }
body {
  margin: 0 auto;
  max-width: 42rem;
  padding: 0 1rem 3rem;
  background: var(--bg);
  color: var(--fg);
  font: 16px/1.5 system-ui, sans-serif;
}
.bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding-block: 0.75rem;
  border-bottom: 1px solid var(--line);
  margin-bottom: 1.5rem;
  color: var(--fg-1);
}
.bar a { color: var(--fg-1); text-decoration: none; }
.bar a:hover { color: var(--fg); }
h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
.posts { list-style: none; margin: 0; padding: 0; }
.posts li { padding-block: 0.75rem; border-bottom: 1px solid var(--line); }
.posts a { color: var(--fg); font-weight: 600; text-decoration: none; }
.meta { display: block; margin: 0; color: var(--fg-1); font-size: 0.85rem; }
form { display: grid; gap: 1rem; }
label { display: grid; gap: 0.35rem; color: var(--fg-1); font-size: 0.8rem; }
label.check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.95rem; color: var(--fg); }
input, textarea {
  width: 100%;
  padding: 0.6rem 0.7rem;
  font: inherit;
  color: var(--fg);
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: 6px;
}
input[type="checkbox"] { width: auto; }
.title-input { font-size: 1.35rem; font-weight: 600; }
textarea { font-family: ui-monospace, monospace; font-size: 0.9rem; resize: vertical; }
.body-input { min-height: 55vh; }
.actions {
  position: sticky;
  bottom: 0;
  display: flex;
  gap: 0.5rem;
  padding-block: 0.75rem;
  background: var(--bg);
  border-top: 1px solid var(--line);
}
button {
  flex: 1;
  padding: 0.8rem;
  font: inherit;
  color: var(--fg);
  background: var(--bg-1);
  border: 1px solid var(--line);
  border-radius: 6px;
}
.status { padding: 0.6rem 0.8rem; border: 1px solid var(--line); border-radius: 6px; color: var(--fg-1); }
.status.error { color: var(--fg); border-color: var(--fg-1); }
`

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>${CSS}</style>
</head>
<body>
${body}
</body>
</html>`
}

function listPage(posts: Array<Post>): string {
  const items = posts
    .map((post) => {
      const state = post.published ? post.createdAt : `${post.createdAt} · draft`
      return `<li><a href="/edit/${post.slug}">${escapeHtml(post.title)}</a><span class="meta">${escapeHtml(state)}</span></li>`
    })
    .join("")

  return `<header class="bar"><span>${posts.length} posts</span><a href="/new">New post</a></header>
<h1>Posts</h1>
<ul class="posts">${items}</ul>`
}

function statusLine(text: string, isError: boolean): string {
  if (!text) return ""
  return `<p class="status${isError ? " error" : ""}">${escapeHtml(text)}</p>`
}

function formPage(post: Post, status: string): string {
  const isNew = post.slug === ""
  const error = status !== "saved" && status !== ""

  return `<header class="bar">
  <a href="/">← Posts</a>
  <span>${isNew ? "New post" : escapeHtml(post.slug)}</span>
</header>
${statusLine(status, error)}
<form method="post" action="/save">
  <input type="hidden" name="slug" value="${escapeHtml(post.slug)}">
  <label>Title
    <input class="title-input" name="title" value="${escapeHtml(post.title)}" required>
  </label>
  <label>Description
    <textarea name="description" rows="2" required>${escapeHtml(post.description)}</textarea>
  </label>
  <label>Tags, comma separated
    <input name="tags" value="${escapeHtml(post.tags.join(", "))}">
  </label>
  <label>Created
    <input type="date" name="createdAt" value="${escapeHtml(post.createdAt)}" required>
  </label>
  <label>Updated, optional
    <input type="date" name="updatedAt" value="${escapeHtml(post.updatedAt)}">
  </label>
  <label class="check">
    <input type="checkbox" name="published"${post.published ? " checked" : ""}>
    Published
  </label>
  <label>Body
    <textarea class="body-input" name="body">${escapeHtml(post.body)}</textarea>
  </label>
  <p class="meta">Save writes the file on the laptop. Commit and push it however you normally do.</p>
  <div class="actions">
    <button name="action" value="save">Save</button>
  </div>
</form>`
}

function statusText(status: string): string {
  return status === "saved" ? "Saved." : ""
}

function redirect(location: string): Response {
  return new Response(null, { status: 303, headers: { location } })
}

function html(body: string, code = 200): Response {
  return new Response(page("blog editor", body), {
    status: code,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  })
}

async function handleSave(request: Request): Promise<Response> {
  const form = await request.formData()
  const requested = String(form.get("slug") ?? "").trim()

  let base = blankPost()
  if (requested) {
    if (!SLUG.test(requested) || !existsSync(postPath(requested))) {
      return html(
        page("Not found", `<p>There is no post called ${escapeHtml(requested)}.</p>`),
        404,
      )
    }
    base = await readPost(requested)
  }

  const { post, error } = draftFromForm(form, base)
  if (error) return html(page(post.title || "New post", formPage(post, error)), 400)

  if (!post.slug) {
    const slug = slugify(post.title)
    if (!slug) {
      const said = "That title has no letters or numbers, so it needs a slug. Use an ASCII title."
      return html(page(post.title, formPage(post, said)), 400)
    }
    post.slug = uniqueSlug(slug)
  }

  await writePost(post)

  return redirect(`/edit/${post.slug}?status=saved`)
}

async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url)

  if (!authorized(request, url)) {
    return new Response(
      "Add ?key=<token> to the URL. The token is printed where the editor started.",
      {
        status: 401,
        headers: { "content-type": "text/plain; charset=utf-8" },
      },
    )
  }

  const response = await route(request, url)

  if (url.searchParams.get("key") === TOKEN) {
    response.headers.set(
      "set-cookie",
      `editor=${TOKEN}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`,
    )
  }

  return response
}

async function route(request: Request, url: URL): Promise<Response> {
  if (request.method === "GET" && url.pathname === "/") {
    return html(page("Posts", listPage(await listPosts())))
  }

  if (request.method === "GET" && url.pathname === "/new") {
    return html(page("New post", formPage(blankPost(), "")))
  }

  if (request.method === "POST" && url.pathname === "/save") return handleSave(request)

  const edit = /^\/edit\/([a-z0-9-]+)$/.exec(url.pathname)
  if (request.method === "GET" && edit) {
    const slug = edit[1]
    if (!existsSync(postPath(slug))) {
      return html(page("Not found", `<p>There is no post called ${escapeHtml(slug)}.</p>`), 404)
    }
    return html(
      page(slug, formPage(await readPost(slug), statusText(url.searchParams.get("status") ?? ""))),
    )
  }

  return new Response("Not found", { status: 404 })
}

function authorized(request: Request, url: URL): boolean {
  if (url.searchParams.get("key") === TOKEN) return true
  const cookie = request.headers.get("cookie") ?? ""
  return cookie.split(";").some((part) => part.trim() === `editor=${TOKEN}`)
}

function loadToken(): string {
  const state = process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state")
  const directory = join(state, "blog-editor")
  const file = join(directory, "token")

  try {
    const existing = readFileSync(file, "utf8").trim()
    if (existing) return existing
  } catch {
    // No token yet. One is created below.
  }

  const token = randomBytes(16).toString("hex")
  mkdirSync(directory, { recursive: true })
  writeFileSync(file, `${token}\n`, { mode: 0o600 })
  return token
}

function argument(name: string): string {
  const at = process.argv.indexOf(`--${name}`)
  if (at !== -1 && process.argv[at + 1]) return process.argv[at + 1]

  const inline = process.argv.find((value) => value.startsWith(`--${name}=`))
  return inline ? inline.slice(name.length + 3) : ""
}

function tailscaleIp(): string {
  const result = Bun.spawnSync({ cmd: ["tailscale", "ip", "-4"], stdout: "pipe", stderr: "pipe" })
  if (result.exitCode !== 0) return ""

  const decoder = new TextDecoder()
  return decoder.decode(result.stdout).trim().split("\n")[0] ?? ""
}

const TOKEN = loadToken()
const hostname = argument("host") || tailscaleIp() || "127.0.0.1"
const port = Number(argument("port") || "4322")

const server = Bun.serve({ hostname, port, fetch: handle })

console.log(`blog editor     http://${hostname}:${server.port}/?key=${TOKEN}`)
console.log(`token           ${TOKEN}`)

if (hostname === "127.0.0.1") {
  console.log("No Tailscale address found, so only this machine can reach the editor.")
  console.log("Behind `tailscale serve`, this is the expected host.")
}
