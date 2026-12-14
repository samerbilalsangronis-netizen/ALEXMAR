import { chromium, expect } from "@playwright/test";
import { mkdir, mkdtemp, readFile, writeFile, rm, cp } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
const repo = resolve(import.meta.dirname, "..");
await mkdir(join(repo, "test-results"), { recursive: true });
const dir = await mkdtemp(join(repo, "test-results/catalogo-"));
// Estilos por pantalla que importa globals.css.
await cp(join(repo, "src/app/estilos"), join(dir, "app/estilos"), {
  recursive: true,
});
await mkdir(join(dir, "app/inventario"), { recursive: true });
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
let page = await readFile(
  join(repo, "src/app/(privado)/inventario/page.tsx"),
  "utf8",
);
page = page
  .replace("@/lib/supabase", "./datos")
  .replace(
    "@/components/resultados-inventario",
    "../../../../src/components/resultados-inventario",
  )
  .replace("@/lib/lista-inventario", "../../../../src/lib/lista-inventario")
  .replace(
    "@/components/formulario-vivo",
    "../../../../src/components/formulario-vivo",
  )
  .replace(
    "@/components/foto-vehiculo",
    "../../../../src/components/foto-vehiculo",
  )
  .replace(
    "@/components/filtro-visual",
    "../../../../src/components/filtro-visual",
  )
  .replace("@/lib/formatos", "../../../../src/lib/formatos")
  .replace("@/lib/catalogo", "../../../../src/lib/catalogo")
  .replace("@/components/comunes", "./comunes")
  .replace("@/components/menu-barra", "../../../../src/components/menu-barra")
  .replace("@/app/actions", "./actions")
  .replace("@/app/repetidos-actions", "./actions");
await writeFile(
  join(dir, "app/inventario/page.tsx"),
  "// @ts-nocheck -- fixture con datos sintéticos\n" + page,
);
await writeFile(
  join(dir, "app/inventario/comunes.tsx"),
  await readFile(join(repo, "src/components/comunes.tsx")),
);
await writeFile(
  join(dir, "app/inventario/actions.ts"),
  '"use server";export async function guardarProducto(){};export async function guardarConsulta(){};export async function eliminarDesdeLista(id){globalThis.eliminados=[...(globalThis.eliminados||[]),id];return {};}',
);
await mkdir(join(dir, "app/api/inventario/productos"), { recursive: true });
await writeFile(
  join(dir, "app/api/inventario/productos/route.js"),
  `import { consultar } from "../../../inventario/datos";
export async function GET(req){const p=Object.fromEntries(req.nextUrl.searchParams);globalThis.llamadasLista=(globalThis.llamadasLista||0)+1;return Response.json(await consultar('buscar_productos',{p}),{headers:{'x-llamadas':String(globalThis.llamadasLista)}});}
`,
);
await writeFile(
  join(dir, "app/inventario/datos.ts"),
  `// @ts-nocheck -- API simulada solo para el navegador

const filas=[{id:'11111111-1111-4111-8111-111111111111',nombre:'Faro de muestra Fiesta',categoria:'Iluminación',categoria_origen:'FORD',vehiculos:['Fiesta'],precio:'20',fisico:'3',reservado:'0',disponible:'3',minimo:'1',marca:'',referencia:'MUESTRA-01',ubicacion:'Prueba',activo:true},{id:'22222222-2222-4222-8222-222222222222',nombre:'Espejo de muestra Hilux',categoria:'Espejos y retrovisores',categoria_origen:'TOYOTA',vehiculos:['Hilux'],precio:null,fisico:'0',reservado:'0',disponible:'0',minimo:'1',marca:'',referencia:'',ubicacion:'',activo:true}];
function filtrar(p){return filas.filter(a=>!(globalThis.eliminados||[]).includes(a.id)&&(p.precio!=='sin'||a.precio===null)&&(!p.q||a.nombre.toLowerCase().includes(p.q.toLowerCase()))&&(!p.modelo||a.vehiculos.includes(p.modelo))&&(!p.categoria||a.categoria===p.categoria));}
export async function sesion(){const {cookies}=await import('next/headers');const rol=(await cookies()).get('rol')?.value||'ventas';return {perfil:{rol},db:{rpc:async(n,{p})=>n==='fotos_vehiculos'?{data:[],error:null}:p.pendiente ? {data:null,error:{code:'PGRST202',message:'Función pendiente'}}:{data:{total:filtrar(p).length,categorias:[...new Set(filtrar(p).map(a=>a.categoria))].map(nombre=>({nombre,total:filtrar(p).filter(a=>a.categoria===nombre).length})),vehiculos:[...new Set(filtrar(p).flatMap(a=>a.vehiculos))].map(nombre=>({nombre,total:filtrar(p).filter(a=>a.vehiculos.includes(nombre)).length}))},error:null}}};}
export async function consultar(n,{p}={p:{}}){if(n==='opciones_catalogo')return {categorias:['Iluminación','Espejos y retrovisores'],categorias_origen:['FORD','TOYOTA'],vehiculos:['Fiesta','Hilux'],marcas:[],consultas:[{nombre:'Mi Fiesta',filtros:'modelo=Fiesta'}]};const f=filtrar(p);return {total:f.length,pagina:1,paginas:1,filas:f};}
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
  const until = Date.now() + 60000;
  for (;;) {
    try {
      if ((await fetch(base + "/inventario")).ok) break;
    } catch {}
    if (Date.now() > until) throw new Error(logs.slice(-2200));
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  });
  const p = await browser.newPage();
  let pedidosLista = 0;
  p.on("request", (r) => {
    if (r.url().includes("/api/inventario/productos")) pedidosLista++;
  });
  for (const [nombre, width, height] of [
    ["escritorio", 1440, 1000],
    ["movil", 390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    await p.goto(base + "/inventario");
    const busqueda = p.getByRole("textbox", {
      name: "Buscar productos",
      exact: true,
    });
    await busqueda.pressSequentially("fiesta", { delay: 40 });
    await expect(p).toHaveURL(/q=fiesta/);
    await expect(p.locator(".producto")).toHaveCount(1);
    await expect(busqueda).toBeFocused();
    await expect(busqueda).toHaveValue("fiesta");
    // Solo la lista se pide al escribir; los menús se ponen al día detrás.
    await p
      .locator("summary")
      .filter({ hasText: "Explorar con fotos" })
      .click();
    await expect(
      p.getByRole("link", { name: /^Iluminación.*Ver productos/ }),
    ).toHaveAttribute("href", /q=fiesta/);
    await p.keyboard.press("Escape");
    await busqueda.fill("");
    await busqueda.pressSequentially("espejo", { delay: 40 });
    await expect(p.locator(".producto")).toHaveCount(1);
    await expect(p.locator(".producto h3")).toHaveText(
      "Espejo de muestra Hilux",
    );
    if (pedidosLista === 0)
      throw new Error("El buscador volvió a armar toda la pantalla");
    await expect(busqueda).toBeFocused();
    await p.goto(base + "/inventario");
    // Barra compacta: los resultados quedan visibles sin desplazarse.
    const caja = await p.locator(".producto").first().boundingBox();
    if (!caja || caja.y > height)
      throw new Error("El primer producto quedó fuera de la pantalla");
    await expect(p.locator(".filtro-categoria")).toBeHidden();
    await p.locator("summary").filter({ hasText: "Disponibilidad" }).click();
    await p
      .locator(".filtro-stock label")
      .filter({ hasText: "Disponible" })
      .click();
    await expect(p).toHaveURL(/stock=disponible/);
    await expect(p.locator(".filtro-stock")).toBeHidden();
    await expect(
      p.getByRole("link", { name: "Quitar Existencias: Disponible" }),
    ).toBeVisible();
    await p.getByRole("link", { name: "Limpiar", exact: true }).click();
    await expect(p).not.toHaveURL(/stock=/);
    await p.locator("summary").filter({ hasText: "Pieza" }).click();
    await expect(p.locator(".filtro-categoria")).toBeVisible();
    await p.keyboard.press("Escape");
    await expect(p.locator(".filtro-categoria")).toBeHidden();
    await p
      .locator("summary")
      .filter({ hasText: "Explorar con fotos" })
      .click();
    await p.getByRole("link", { name: "Por vehículo", exact: true }).click();
    await expect(
      p.getByRole("link", { name: /^Fiesta.*Ver productos/ }),
    ).toBeVisible();
    await p.getByRole("link", { name: /^Fiesta.*Ver productos/ }).click();
    await p.waitForURL("**/*modelo=Fiesta*");
    await expect(p.locator(".producto")).toHaveCount(1);
    await expect(p.locator('input[name="modelo"]')).toHaveValue("Fiesta");
    const href = await p.locator(".producto").getAttribute("href");
    if (!decodeURIComponent(href).includes("modelo=Fiesta"))
      throw new Error("Se perdió el filtro de retorno");
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw new Error("Desbordamiento horizontal");
    await p.goto(base + "/inventario");
    await p.screenshot({
      path: "/tmp/alexmar-catalogo-" + nombre + ".png",
      fullPage: true,
    });
  }
  // Administrador: «Eliminar» en los productos pendientes de precio.
  await expect(p.getByRole("button", { name: /^Eliminar / })).toHaveCount(0);
  await p
    .context()
    .addCookies([{ name: "rol", value: "administrador", url: base }]);
  for (const [nombre, width, height] of [
    ["escritorio", 1440, 900],
    ["movil", 390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    await p.goto(base + "/inventario?precio=sin");
    await expect(p.locator(".producto")).toHaveCount(1);
    // Solo los productos sin precio tienen el botón.
    await expect(p.getByRole("button", { name: /^Eliminar / })).toHaveCount(1);
    await p.screenshot({ path: "/tmp/alexmar-boton-" + nombre + ".png" });
    await p
      .getByRole("button", { name: "Eliminar Espejo de muestra Hilux" })
      .click();
    await expect(
      p.getByText("Podrás recuperarlo en la papelera"),
    ).toBeVisible();
    await p.screenshot({ path: "/tmp/alexmar-eliminar-" + nombre + ".png" });
    if (nombre === "escritorio") {
      await p.getByRole("button", { name: "Cancelar" }).click();
      await expect(p.getByRole("button", { name: /^Eliminar / })).toHaveCount(
        1,
      );
    } else {
      await p.getByRole("button", { name: "Sí, eliminar" }).click();
      await expect(p.locator(".producto")).toHaveCount(0);
      await expect(
        p.getByText("No hay productos para esta búsqueda"),
      ).toBeVisible();
    }
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw new Error("Desbordamiento horizontal con Eliminar");
  }
  await p.goto(base + "/inventario");
  await expect(p.locator(".producto")).toHaveCount(1);
  console.log(
    "Navegador: barra compacta con menús, chips y Limpiar, grupos categoría/vehículo, Fiesta filtrado, retorno a ficha, 1440/390 px sin desbordamiento, Eliminar en pendientes de precio (confirmar/cancelar). Datos sintéticos/sesión simulada; sin conexiones a Supabase.",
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
