// Prueba de navegador de «Productos repetidos» con datos sintéticos y sesión simulada.
// Uso: CHROMIUM=/opt/pw-browsers/chromium node tests/repetidos.browser.mjs
import { chromium, expect } from "@playwright/test";
import { mkdir, mkdtemp, readFile, writeFile, rm, cp } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
const repo = resolve(import.meta.dirname, "..");
await mkdir(join(repo, "test-results"), { recursive: true });
const dir = await mkdtemp(join(repo, "test-results/repetidos-"));
// Estilos por pantalla que importa globals.css.
await cp(join(repo, "src/app/estilos"), join(dir, "app/estilos"), {
  recursive: true,
});
const ruta = join(dir, "app/inventario/repetidos");
await mkdir(ruta, { recursive: true });
await writeFile(join(dir, "package.json"), "{}");
await writeFile(
  join(dir, "next.config.mjs"),
  `export default {turbopack:{root:${JSON.stringify(repo)}}}`,
);
await writeFile(
  join(dir, "app/globals.css"),
  await readFile(join(repo, "src/app/globals.css")),
);
await writeFile(
  join(dir, "app/layout.jsx"),
  'import "./globals.css";export default function Layout({children}){return <html lang="es"><body><main style={{maxWidth:1200,margin:"auto",padding:20}}>{children}</main></body></html>}',
);
const src = "../../../../../src/";
const pagina = (
  await readFile(
    join(repo, "src/app/(privado)/inventario/repetidos/page.tsx"),
    "utf8",
  )
)
  .replace("@/lib/supabase", "./datos")
  .replace("@/components/comunes", src + "components/comunes")
  .replace("@/lib/formatos", src + "lib/formatos")
  .replace("@/lib/repetidos", src + "lib/repetidos")
  .replace("@/app/repetidos-actions", "./acciones");
await writeFile(
  join(ruta, "page.tsx"),
  "// @ts-nocheck -- fixture con datos sintéticos\n" + pagina,
);
await writeFile(
  join(ruta, "acciones.ts"),
  (await readFile(join(repo, "src/app/repetidos-actions.ts"), "utf8")).replace(
    "@/lib/supabase",
    "./datos",
  ),
);
await writeFile(
  join(ruta, "datos.ts"),
  `// @ts-nocheck -- API simulada solo para el navegador
const g = globalThis;
g.__rep ??= {
  productos: [
    {id:'a1',nombre:'Faro Ecosport 2014',referencia:'FE-14',marca:'Depo',precio:'35',fisico:'2',disponible:'2',ventas:4,compras:1,activo:true},
    {id:'a2',nombre:'FARO ECO SPORT 2014',referencia:'',marca:'',precio:'30',fisico:'0',disponible:'0',ventas:0,compras:0,activo:true},
    {id:'b1',nombre:'Bombillo H4',referencia:'BH-400',marca:'Philips',precio:'4',fisico:'10',disponible:'10',ventas:12,compras:3,activo:true},
    {id:'b2',nombre:'Bombillo halógeno 12V con nombre bastante largo para el teléfono',referencia:'bh 400',marca:'',precio:null,fisico:'1',disponible:'1',ventas:0,compras:0,activo:true},
  ],
  pares: [{a:'a1',b:'a2',motivo:'Mismo nombre',parecido:1},{a:'b1',b:'b2',motivo:'Misma referencia',parecido:1}],
  descartados: [],
};
const s = g.__rep;
const activo = (id) => s.productos.find((p) => p.id === id).activo;
async function rpc(n, { p }) {
  if (n === 'productos_repetidos') {
    const pares = s.pares.filter((x) => activo(x.a) && activo(x.b) && !s.descartados.includes(x.a + ':' + x.b));
    const ids = new Set(pares.flatMap((x) => [x.a, x.b]));
    return { data: { pares, productos: s.productos.filter((x) => ids.has(x.id)) }, error: null };
  }
  if (n === 'papelera_producto') {
    const x = s.productos.find((y) => y.id === p.id);
    x.activo = !p.enviar;
    x.enviado = p.enviar ? '2026-12-10T20:00:00Z' : null;
    return { data: null, error: null };
  }
  if (n === 'descartar_repetidos') { s.descartados.push(p.a + ':' + p.b); return { data: null, error: null }; }
  if (n === 'papelera_productos') {
    const filas = s.productos.filter((x) => !x.activo);
    return { data: { total: filas.length, pagina: 1, hay_mas: false, filas }, error: null };
  }
  return { data: null, error: { code: 'X', message: 'desconocida ' + n } };
}
export async function sesion() { return { perfil: { rol: 'administrador' }, db: { rpc } }; }
`,
);
const sock = createServer();
await new Promise((r) => sock.listen(0, "127.0.0.1", r));
const port = sock.address().port;
await new Promise((r) => sock.close(r));
const child = spawn(
  process.execPath,
  [
    join(repo, "node_modules/next/dist/bin/next"),
    "dev",
    "--port",
    String(port),
    "--hostname",
    "127.0.0.1",
  ],
  { cwd: dir, detached: true, stdio: ["ignore", "pipe", "pipe"] },
);
let logs = "";
child.stdout.on("data", (c) => (logs += c));
child.stderr.on("data", (c) => (logs += c));
let browser;
try {
  const base = "http://127.0.0.1:" + port;
  const url = base + "/inventario/repetidos";
  const until = Date.now() + 90000;
  for (;;) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {}
    if (Date.now() > until) throw new Error(logs.slice(-2200));
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  });
  const p = await browser.newPage({ deviceScaleFactor: 2 });
  for (const [nombre, width, height] of [
    ["escritorio", 1440, 1000],
    ["movil", 390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    await p.goto(url);
    await expect(p.locator(".repetidos-grupo")).toHaveCount(2);
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw new Error("Desbordamiento horizontal en " + nombre);
    await p.screenshot({
      path: join(repo, "test-results/repetidos-" + nombre + ".png"),
      fullPage: true,
    });
  }
  await p.setViewportSize({ width: 1440, height: 1000 });
  // Enviar a la papelera.
  await p
    .getByRole("button", { name: "Enviar a la papelera FARO ECO SPORT 2014" })
    .click();
  await expect(p.getByText("Producto enviado a la papelera.")).toBeVisible();
  await expect(p.locator(".repetidos-grupo")).toHaveCount(1);
  // No son repetidos.
  await p.getByRole("button", { name: "No son repetidos" }).click();
  await expect(p.getByText("ese grupo no volverá")).toBeVisible();
  await expect(p.locator(".repetidos-grupo")).toHaveCount(0);
  // Papelera y restaurar.
  await p.getByRole("link", { name: "Papelera" }).click();
  await expect(p.locator(".repetidos-papelera li")).toHaveCount(1);
  await p.screenshot({
    path: join(repo, "test-results/repetidos-papelera.png"),
    fullPage: true,
  });
  await p.getByRole("button", { name: "Restaurar" }).click();
  await expect(p.getByText("Producto restaurado")).toBeVisible();
  await expect(p.getByText("La papelera está vacía.")).toBeVisible();
  console.log(
    "Navegador: grupos de repetidos, papelera, no son repetidos, restaurar y 1440/390 px sin desbordamiento. Datos sintéticos; sin Supabase.",
  );
} finally {
  await browser?.close();
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {}
  await new Promise((r) =>
    child.exitCode !== null ? r() : child.once("exit", r),
  );
  await rm(dir, { recursive: true, force: true });
}
