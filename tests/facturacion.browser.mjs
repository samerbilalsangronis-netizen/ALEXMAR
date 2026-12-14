// Interfaz y endpoints reales, sesión/DB simuladas. No escribe en Supabase.
import { chromium, expect } from "@playwright/test";
import { mkdir, mkdtemp, readFile, writeFile, rm, cp } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
const repo = resolve(import.meta.dirname, "..");
await mkdir(join(repo, "test-results"), { recursive: true });
const dir = await mkdtemp(join(repo, "test-results/rapida-"));
// Estilos por pantalla que importa globals.css.
await cp(join(repo, "src/app/estilos"), join(dir, "app/estilos"), {
  recursive: true,
});
await writeFile(join(dir, "package.json"), "{}");
await writeFile(
  join(dir, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      target: "ES2017",
      lib: ["dom", "dom.iterable", "esnext"],
      skipLibCheck: true,
      strict: false,
      noEmit: true,
      esModuleInterop: true,
      module: "esnext",
      moduleResolution: "bundler",
      jsx: "react-jsx",
      resolveJsonModule: true,
      paths: {
        "@/lib/supabase": ["./datos.ts"],
        "@/lib/pdf-publico": ["./datos.ts"],
        "@/app/actions": ["./acciones.ts"],
        "@/app/clientes-actions": ["./clientes-actions.ts"],
        "@/*": ["../../src/*"],
      },
    },
    include: ["**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
    exclude: ["node_modules"],
  }),
);
await writeFile(
  join(dir, "next.config.mjs"),
  `export default {turbopack:{root:${JSON.stringify(repo)}}}`,
);
for (const path of [
  "layout.tsx",
  "globals.css",
  "(privado)/layout.tsx",
  "(privado)/facturacion/page.tsx",
  "(privado)/facturacion/nueva/page.tsx",
  "(privado)/facturacion/[id]/page.tsx",
  "(privado)/clientes/[id]/page.tsx",
  "(privado)/clientes/page.tsx",
  "(privado)/inventario/[id]/page.tsx",
  "api/gestion/route.ts",
  "(privado)/clientes/nuevo/page.tsx",
  "(privado)/inventario/pendientes/page.tsx",
  "api/facturacion/buscar/route.ts",
  "api/facturacion/rapida/route.ts",
  "api/facturacion/credito/route.ts",
  "api/facturacion/producto/route.ts",
  "api/clientes/abonar/route.ts",
  "api/clientes/factura/route.ts",
  "api/clientes/abonos/corregir/route.ts",
  "api/clientes/abonos/historial/route.ts",
  "api/clientes/abonos/fila/route.ts",
  "api/clientes/[id]/documento/route.ts",
  "compartir/pdf/[token]/route.ts",
  "api/inventario/pendientes/route.ts",
  "api/facturacion/[id]/imprimir/route.ts",
]) {
  const destino = join(dir, "app", path);
  await mkdir(destino.slice(0, destino.lastIndexOf("/")), { recursive: true });
  await writeFile(
    destino,
    (path.endsWith("tsx") || path.endsWith(".ts")
      ? "// @ts-nocheck -- fixture sintética\n"
      : "") + (await readFile(join(repo, "src/app", path), "utf8")),
  );
}
await mkdir(join(dir, "public"), { recursive: true });
await writeFile(
  join(dir, "public/logo-alexmar-sin-telefono.png"),
  await readFile(join(repo, "public/logo-alexmar-sin-telefono.png")),
);
await writeFile(
  join(dir, "acciones.ts"),
  '"use server";export async function salir(){};export async function anularVenta(){};export async function emitirVenta(){};export async function guardarProducto(){};export async function ajustarStock(){};export async function guardarClasificacion(){};export async function guardarCompatibilidad(){};export async function eliminarCompatibilidad(){};',
);
await mkdir(join(dir, "assets/fonts"), { recursive: true });
for (const f of ["OpenSans-Regular.ttf", "OpenSans-Bold.ttf"])
  await writeFile(
    join(dir, "assets/fonts", f),
    await readFile(join(repo, "assets/fonts", f)),
  );
const stateFile = join(dir, "estado.json"),
  rolFile = join(dir, "rol.json");
const clienteId = "11111111-1111-4111-8111-111111111111",
  variante = "33333333-3333-4333-8333-333333333333";
await writeFile(rolFile, JSON.stringify("administrador"));
await writeFile(
  stateFile,
  JSON.stringify({
    clientes: [
      {
        id: clienteId,
        nombre: "Cliente de crédito de prueba",
        documento: "PRUEBA",
        telefono: "",
        direccion: "",
      },
    ],
    productos: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        variante_id: variante,
        nombre: "Faro Toyota de muestra",
        precio: "60",
        disponible: "10",
      },
    ],
    ventas: [],
    pendientes: [],
    abonos: [],
  }),
);
await writeFile(
  join(dir, "clientes-actions.ts"),
  "// @ts-nocheck\n" +
    (await readFile(join(repo, "src/app/clientes-actions.ts"), "utf8")),
);
await writeFile(
  join(dir, "datos.ts"),
  `// @ts-nocheck -- datos sintéticos
import {readFile,writeFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';import Decimal from 'decimal.js';
const archivo=${JSON.stringify(stateFile)},roles=${JSON.stringify(rolFile)};
const perfil=async()=>({rol:JSON.parse(await readFile(roles,'utf8')),nombre:'Admin de prueba'});
async function rpc(n,args={}){const e=JSON.parse(await readFile(archivo,'utf8'));const guardar=()=>writeFile(archivo,JSON.stringify(e));const pag=(filas)=>({filas,total:filas.length,pagina:1,paginas:1});
if(n==='mi_perfil')return {data:await perfil()};
if(n==='configuracion_facturacion')return {data:{version:11,version_rapida:18,descontar_stock:false}};
if(n==='buscar_clientes')return {data:pag(e.clientes.filter(c=>c.activo!==false&&(!args.p.q||c.nombre.toLowerCase().includes(args.p.q.toLowerCase()))).map(c=>({...c,saldo:'0'})))};
if(n==='editar_cliente'){Object.assign(e.clientes.find(c=>c.id===args.p.id),args.p);await guardar();return {data:args.p.id};}
if(n==='retirar_cliente'){e.clientes.find(c=>c.id===args.p.id).activo=false;await guardar();return {data:null};}
if(n==='ficha_producto'){const a=e.productos.find(a=>a.id===args.p_id);return {data:a?{...a,activo:true,fisico:a.disponible,reservado:'0',costo:null,minimo:'0'}:null};}
if(n==='listar_compatibilidades')return {data:pag([])};
if(n==='clasificacion_producto')return {data:null};
if(n==='kardex')return {data:pag((e.movimientos||[]).filter(m=>m.producto===args.p_id).slice().reverse())};
if(n==='mover_existencia'){const a=e.productos.find(a=>a.id===args.p.id),antes=a.disponible,delta=new Decimal(args.p.cantidad).times(args.p.tipo==='entrada'?1:-1);a.disponible=new Decimal(antes).plus(delta).toFixed();e.movimientos??=[];e.movimientos.push({id:args.p.clave,producto:a.id,antes,saldo:a.disponible,cantidad:delta.toFixed(),usuario:'Admin de prueba',creado:new Date().toISOString(),motivo:args.p.motivo});await guardar();return {data:null};}
if(n==='registrar_producto_pendiente'){const p=args.p,q=e.pendientes.find(q=>q.linea_id===p.linea);e.productos.push({id:p.linea,variante_id:p.linea,nombre:p.nombre,precio:p.precio,disponible:p.stock});e.pendientes=e.pendientes.filter(q=>q.linea_id!==p.linea);await guardar();return {data:p.linea};}

if(n==='buscar_productos')return {data:pag(e.productos.filter(a=>!args.p.q||a.nombre.toLowerCase().includes(args.p.q.toLowerCase())))};
if(n==='documento_cuenta_pdf'){const r=await rpc('estado_cliente',{p_id:args.p_cliente});return {data:{...r.data,generado:new Date().toISOString()}};}
if(n==='guardar_pdf_compartido'){e.pdfs??=[];const p={id:randomUUID(),token:args.p_token,nombre:args.p_nombre,base64:args.p_base64,vence:new Date(Date.now()+7*86400000).toISOString()};e.pdfs.push(p);await guardar();return {data:{id:p.id,vence:p.vence}};}
if(n==='leer_pdf_compartido'){const p=e.pdfs?.find(p=>p.token===args.p_token&&!p.revocado&&new Date(p.vence).getTime()>Date.now());return {data:p?{nombre:p.nombre,base64:p.base64}:null};}
if(n==='revocar_pdf_compartido'){e.pdfs.find(p=>p.id===args.p_id).revocado=true;await guardar();return {data:null};}
if(n==='ficha_venta')return {data:e.ventas.find(v=>v.id===args.p_id)};
if(n==='pasar_factura_a_credito'){
 const p=args.p,v=e.ventas.find(v=>v.id===p.id);if(!v||v.condicion!=='contado')return {error:{message:'La factura ya no está de contado.'}};
 const c=p.cliente_id?e.clientes.find(c=>c.id===p.cliente_id):{id:randomUUID(),...p.cliente};if(!p.cliente_id)e.clientes.push(c);
 v.conversion_credito={creado:'2026-12-05T15:00:00Z',motivo:p.motivo,cobro_registrado:v.pagado,abono_real:p.abono_real,usuario:'Admin de prueba'};
 v.pagos.push({tipo:'reversion',monto:new Decimal(v.pagado).negated().toFixed(),metodo:v.metodo_pago,creado:'2026-12-05T15:00:00Z'});
 v.condicion='credito';v.cliente_id=c.id;v.cliente=c;v.abono=p.abono_real;v.pagado=p.abono_real;v.saldo=new Decimal(v.total).minus(v.pagado).toFixed();v.version++;await guardar();return {data:c.id};}

if(n==='emitir_factura_rapida'){
 const p=args.p,previo=e.ventas.find(v=>v.id===p.id);if(previo)return {data:p.id};
 const lineas=p.lineas.map((l,i)=>({...l,id:randomUUID(),orden:i+1,importe:new Decimal(l.cantidad).times(l.precio).toFixed()})),total=lineas.reduce((s,l)=>s.plus(l.importe),new Decimal(0)).toFixed();
 const c=e.clientes.find(c=>c.id===p.cliente_id)||{nombre:p.cliente_contado?.nombre||'Consumidor final',documento:p.cliente_contado?.documento||'',telefono:p.cliente_contado?.telefono||'',direccion:''};
 const v={...p,cliente:c,numero:e.ventas.length+1,estado:'confirmada',version:2,total,subtotal:total,descontar_stock:false,pagado:p.abono,saldo:new Decimal(total).minus(p.abono).toFixed(),creado:'2026-11-23T15:00:00Z',emitido:'2026-11-23T15:00:00Z',lineas,pagos:new Decimal(p.abono).gt(0)?[{tipo:'cobro',monto:p.abono,metodo:p.metodo_pago,creado:'2026-11-23T15:00:00Z'}]:[]};e.ventas.push(v);
 for(const l of lineas)if(l.clase_linea==='producto_pendiente')e.pendientes.push({linea_id:l.id,venta_id:v.id,numero:v.numero,cliente:c.nombre,descripcion:l.descripcion,cantidad:l.cantidad,precio:l.precio,importe:l.importe});await guardar();return {data:p.id};}
if(n==='buscar_ventas'){const filas=e.ventas.map(v=>({...v,cliente:v.cliente.nombre,fecha:v.emitido}));return {data:{version_operacion:20,...pag(filas),resumen:{facturado:filas.reduce((s,v)=>s.plus(v.total),new Decimal(0)).toFixed(),cobrado:filas.reduce((s,v)=>s.plus(v.pagado),new Decimal(0)).toFixed(),pendiente:filas.reduce((s,v)=>s.plus(v.saldo),new Decimal(0)).toFixed(),emitidas:filas.length}}};}
if(n==='estado_cliente'){const cliente=e.clientes.find(c=>c.id===args.p_id);const vs=e.ventas.filter(v=>v.cliente_id===args.p_id),cargos=vs.reduce((s,v)=>s.plus(v.total),new Decimal(0)),abonos=vs.reduce((s,v)=>s.plus(v.pagado),new Decimal(0));const filas=vs.flatMap(v=>[{id:v.id,fecha:v.emitido,descripcion:'Factura V-'+v.numero+' · '+v.lineas.map(l=>l.descripcion).join(', '),tipo:'CARGO',importe:v.total,saldo:v.saldo},...v.pagos.map((p,i)=>({id:p.id||p.abono||v.id+'-pago-'+i,fecha:p.creado,descripcion:'Abono '+p.metodo,tipo:'ABONO',importe:p.monto,saldo:v.saldo}))]);return {data:{...pag(filas),cliente,anterior:'0',final:cargos.minus(abonos).toFixed(),cargos:cargos.toFixed(),abonos:abonos.toFixed(),moneda:'USD'}};}
if(n==='guardar_cliente'){const i=e.clientes.findIndex(c=>c.id===args.p.id);if(i<0)e.clientes.push(args.p);else e.clientes[i]=args.p;await guardar();return {data:args.p.id};}
if(n==='lineas_cuenta_cliente')return {data:e.ventas.filter(v=>args.p_movimientos.includes(v.id)&&v.cliente_id===args.p_cliente).map(v=>({movimiento_id:v.id,venta_id:v.id,numero:v.numero,version:v.version,estado:v.estado,total:v.total,editable:v.estado==='confirmada'&&v.condicion==='credito',lineas:v.lineas.map(l=>({...l,seccion:l.seccion||null,fija:false}))}))};
if(n==='editar_factura_cuenta'){const p=args.p,v=e.ventas.find(v=>v.id===p.id);if(v.version!==p.version)return {error:{message:'La factura cambió mientras editabas. Recarga y vuelve a intentarlo.'}};
 v.lineas=p.lineas.map((l,i)=>{const previa=v.lineas.find(x=>x.id===l.id);return {...previa,...l,descripcion:previa?.variante_id?previa.descripcion:l.descripcion,id:l.id||randomUUID(),orden:i+1,seccion:l.seccion||null,importe:new Decimal(l.cantidad).times(l.precio).toFixed()};});
 v.total=v.subtotal=v.lineas.reduce((s,l)=>s.plus(l.importe),new Decimal(0)).toFixed();v.saldo=new Decimal(v.total).minus(v.pagado).toFixed();v.version++;await guardar();return {data:{id:v.id,total:v.total}};}
if(n==='listar_productos_sin_cargar')return {data:pag(e.pendientes)};
if(n==='vincular_producto_pendiente'){const q=e.pendientes.find(q=>q.linea_id===args.p_linea);if(q){const v=e.ventas.find(v=>v.id===q.venta_id);v.lineas.find(l=>l.id===q.linea_id).variante_id=args.p_variante;e.pendientes=e.pendientes.filter(q=>q.linea_id!==args.p_linea);}await guardar();return {data:null};}
if(n==='crear_producto_venta'){const a={id:args.p.id,variante_id:args.p.id,nombre:args.p.nombre,precio:args.p.precio,disponible:'0'};if(!e.productos.some(a=>a.id===args.p.id))e.productos.push(a);await guardar();return {data:a};}
if(n==='abonar_cuenta_cliente'){if(e.abonos.some(a=>a.id===args.p.id))return {data:args.p.id};const v=e.ventas.find(v=>v.cliente_id===args.p.cliente_id);v.pagado=new Decimal(v.pagado).plus(args.p.monto).toFixed();v.saldo=new Decimal(v.total).minus(v.pagado).toFixed();v.pagos.push({tipo:'cobro',monto:args.p.monto,metodo:args.p.metodo,creado:'2026-11-23T16:00:00Z',abono:args.p.id});e.abonos.push({...args.p,original:args.p.monto,actual:args.p.monto,correcciones:0});await guardar();return {data:args.p.id};}
if(n==='listar_abonos_cliente')return {data:pag(e.abonos.filter(a=>a.cliente_id===args.p_id).map(a=>({...a,tipo:'cuenta',moneda:'USD',editable:true,impedimento:'',creado:'2026-11-23T16:00:00Z',autor:'Admin de prueba',referencia:a.referencia||'',revision:'rev-'+a.correcciones+'-'+a.actual})))};
if(n==='cortes_cliente')return {data:[]};
if(n==='abono_de_fila'){const v=e.ventas.flatMap(v=>v.pagos).find(p=>(p.id||p.abono)===args.p_movimiento);const a=v&&e.abonos.find(a=>a.id===v.abono&&a.cliente_id===args.p_cliente);return {data:a?{...a,tipo:'cuenta',moneda:'USD',editable:true,impedimento:'',creado:'2026-11-23T16:00:00Z',autor:'Admin de prueba',referencia:a.referencia||'',revision:'rev-'+a.correcciones+'-'+a.actual}:null};}
if(n==='historial_correcciones_abono')return {data:pag((e.correccionesAbonos||[]).filter(c=>c.origen_id===args.p_id))};
if(n==='corregir_abono_cliente'){
 const p=args.p,a=e.abonos.find(a=>a.id===p.id);if(e.correccionesAbonos?.some(c=>c.id===p.clave))return {data:p.clave};
 if(!a||a.cliente_id!==p.cliente_id)return {error:{message:'Abono no encontrado.'}};
 const v=e.ventas.find(v=>v.cliente_id===a.cliente_id),nuevo=new Decimal(p.monto),total=new Decimal(v.total);
 if(nuevo.gt(total))return {error:{message:'El abono corregido supera la deuda disponible.'}};
 const anterior=a.actual;e.correccionesAbonos??=[];e.correccionesAbonos.push({id:p.clave,origen_id:a.id,anterior,nuevo:p.monto,metodo_anterior:a.metodo,metodo:p.metodo,referencia_anterior:a.referencia||'',referencia:p.referencia,motivo:p.motivo,autor:'Admin de prueba',creado:'2026-11-26T15:00:00Z'});
 v.pagado=new Decimal(v.pagado).minus(anterior).plus(p.monto).toFixed();v.saldo=total.minus(v.pagado).toFixed();a.actual=p.monto;a.metodo=p.metodo;a.referencia=p.referencia;a.correcciones++;
 v.pagos.push({tipo:'reversion',monto:new Decimal(anterior).negated().toFixed(),metodo:'Zelle',creado:'2026-11-26T15:00:00Z'},{tipo:'cobro',monto:p.monto,metodo:p.metodo,creado:'2026-11-26T15:00:00Z',abono:a.id,id:p.clave});await guardar();return {data:p.clave};}
if(n==='registrar_gasto'){e.gastos??=[];if(!e.gastos.some(g=>g.id===args.p.id))e.gastos.push({...args.p,fecha:new Date().toISOString(),tienda:'tovar',usuario:'Admin de prueba'});await guardar();return {data:args.p.id};}
if(n==='quitar_gasto'){e.gastos.find(g=>g.id===args.p_id).anulado=true;await guardar();return {data:null};}
if(n==='control_ventas'){const D=x=>new Decimal(x||0),vs=e.ventas.filter(v=>v.estado==='confirmada'),cont=vs.filter(v=>v.condicion==='contado'),cred=vs.filter(v=>v.condicion==='credito');
 const pc=cont.reduce((s,v)=>s.plus(v.pagado),D(0)),ab=e.abonos.map(a=>({fecha:'2026-11-23T16:00:00Z',tienda:'tovar',monto:a.actual,metodo:a.metodo,cliente_id:a.cliente_id,cliente:e.clientes.find(c=>c.id===a.cliente_id)?.nombre,debe:'0'})),at=ab.reduce((s,a)=>s.plus(a.monto),D(0)),ct=cred.reduce((s,v)=>s.plus(v.total),D(0)),q=(args.p.q||'').toLowerCase();
 return {data:{resumen:{contado:pc.toFixed(),abonos:at.toFixed(),entro:pc.plus(at).toFixed(),credito:ct.toFixed(),proveedores:'0',gastos:(e.gastos||[]).filter(g=>!g.anulado).reduce((s,g)=>s.plus(g.monto),D(0)).toFixed(),queda:pc.plus(at).minus((e.gastos||[]).filter(g=>!g.anulado).reduce((s,g)=>s.plus(g.monto),D(0))).toFixed(),ventas_contado:cont.length,clientes_credito:new Set(cred.map(v=>v.cliente_id)).size,clientes_abono:ab.length,por_cobrar:cred.reduce((s,v)=>s.plus(v.saldo),D(0)).toFixed()},
 por_tienda:[{tienda:'tovar',entro:pc.plus(at).toFixed(),credito:ct.toFixed()},{tienda:'pueblo_llano',entro:'0',credito:'0'}],
 metodos:[...new Set(cont.map(v=>v.metodo_pago))].map(m=>({metodo:m,entro:cont.filter(v=>v.metodo_pago===m).reduce((s,v)=>s.plus(v.pagado),D(0)).toFixed(),salio:'0'})),
 contado:cont.map(v=>({id:v.id,fecha:v.emitido,tienda:'tovar',total:v.total,metodo:v.metodo_pago,productos:v.lineas.map(l=>l.descripcion+(l.cantidad!=='1'?' ×'+l.cantidad:'')).join(' · '),cliente:v.cliente?.nombre})),
 credito:cred.map(v=>({id:v.id,fecha:v.emitido,tienda:'tovar',total:v.total,pagado:v.abono||'0',productos:v.lineas.map(l=>l.descripcion).join(' · '),cliente_id:v.cliente_id,cliente:v.cliente.nombre,debe:v.saldo})),
 abonos:ab,proveedores:[],gastos:(e.gastos||[]).filter(g=>!g.anulado),busqueda:q?vs.flatMap(v=>v.lineas.filter(l=>(l.descripcion+' '+v.cliente.nombre).toLowerCase().includes(q)).map(l=>({venta_id:v.id,fecha:v.emitido,tienda:'tovar',condicion:v.condicion,cliente:v.cliente.nombre,descripcion:l.descripcion,cantidad:l.cantidad,precio:l.precio,importe:l.importe}))):null}};}
throw new Error('RPC no simulada '+n);}
const db={rpc,auth:{getUser:async()=>({data:{user:{id:'44444444-4444-4444-8444-444444444444'}}})}};
export function conexionPublicaPdf(){return db;}export async function conexion(){return db;}export async function sesion(){return {db,perfil:await perfil()};}export async function consultar(n,p={}){const r=await rpc(n,p);if(r.error)throw new Error(r.error.message);return r.data;}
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
  const base = "http://127.0.0.1:" + port,
    limite = Date.now() + 60000;
  for (;;) {
    try {
      if ((await fetch(base + "/facturacion")).ok) break;
    } catch {}
    if (Date.now() > limite) throw new Error(logs.slice(-5000));
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(base + "/facturacion");
  // Al entrar se elige la tienda; sin elegir, nada más se puede tocar.
  await page
    .getByRole("dialog", { name: "¿En qué tienda estás trabajando?" })
    .getByRole("button", { name: "Tovar", exact: true })
    .click();
  await expect(page.locator(".tienda-inicio")).toHaveCount(0);
  await expect(
    page.locator(".tienda-actual button[aria-pressed=true]"),
  ).toHaveText("Tovar");
  await page
    .locator("main")
    .getByRole("link", { name: "Registrar venta", exact: true })
    .click();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(
    page.getByText("Observaciones, descuento y autorizaciones", {
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.locator("tr[data-fila]")).toHaveCount(15);
  await page.getByText("Datos para el comprobante", { exact: false }).click();
  await page
    .getByLabel("Nombre (opcional)", { exact: true })
    .fill("Comprador de mostrador");
  await page
    .getByRole("combobox", { name: "Producto o servicio fila 1", exact: true })
    .focus();
  await page.getByRole("option", { name: /Faro Toyota de muestra/ }).click();
  await expect(page.getByLabel("Precio fila 1", { exact: true })).toHaveValue(
    "60",
  );
  await page.getByLabel("Precio fila 1", { exact: true }).fill("70");
  await page.getByLabel("Cantidad fila 1", { exact: true }).fill("3");
  for (let i = 2; i <= 15; i++) {
    await page
      .getByRole("combobox", {
        name: "Producto o servicio fila " + i,
        exact: true,
      })
      .fill("Artículo de prueba " + i);
    await page.getByLabel("Cantidad fila " + i, { exact: true }).fill("2");
    await page.getByLabel("Precio fila " + i, { exact: true }).fill(String(i));
  }
  await page
    .locator('tr[data-fila="14"]')
    .getByRole("button", { name: "Producto", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Agregar 5 filas", exact: true })
    .click();
  await expect(page.locator("tr[data-fila]")).toHaveCount(20);
  await page
    .getByRole("combobox", { name: "Producto o servicio fila 20", exact: true })
    .fill("Producto extra de prueba");
  await page.getByLabel("Precio fila 20", { exact: true }).fill("5");
  await page.getByLabel("Cantidad fila 2", { exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByLabel("Cantidad fila 3", { exact: true }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("combobox", {
      name: "Producto o servicio fila 3",
      exact: true,
    }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByLabel("Precio fila 3", { exact: true })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByLabel("Precio fila 2", { exact: true })).toBeFocused();
  await page
    .getByLabel("Método de pago", { exact: true })
    .selectOption("Binance");
  await expect(page.locator(".rapida-total")).toContainText("453");
  await page.getByLabel("Generar factura al registrar la venta").check();
  // Sin paso de revisión: se registra de una vez, como en la hoja del cliente.
  expect(JSON.parse(await readFile(stateFile, "utf8")).ventas).toHaveLength(0);
  await page
    .getByRole("button", { name: "Registrar venta y ver factura", exact: true })
    .click();
  await page.waitForURL(/facturacion\/[a-f0-9-]{36}$/);
  let e = JSON.parse(await readFile(stateFile, "utf8"));
  expect(e.ventas).toHaveLength(1);
  expect(e.ventas[0].cliente_id).toBe(null);
  expect(e.clientes).toHaveLength(1);
  expect(e.ventas[0].total).toBe("453");
  expect(e.ventas[0].lineas).toHaveLength(16);
  expect(e.pendientes).toHaveLength(14);
  expect(e.productos[0].precio).toBe("60");
  await expect(
    page.getByRole("link", { name: /Ver cuenta e historial/ }),
  ).toHaveCount(0);
  const cash = e.ventas[0].id;
  const imprimir = await page.request.get(
    base + "/api/facturacion/" + cash + "/imprimir",
  );
  expect(imprimir.ok()).toBeTruthy();
  expect(await imprimir.text()).toContain("Comprador de mostrador");
  await page.goto(base + "/inventario/pendientes");
  await expect(
    page.getByRole("heading", { name: "Productos por revisar", exact: true }),
  ).toBeVisible();
  const tarjeta = page.locator("article.producto").first();
  await tarjeta
    .getByText("Ya lo tengo con otro nombre: unir", { exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "/tmp/alexmar-por-revisar-390.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await tarjeta
    .getByText("Ya lo tengo con otro nombre: unir", { exact: true })
    .click();
  await tarjeta
    .getByText("Ya lo tengo con otro nombre: unir", { exact: true })
    .click();
  await tarjeta
    .getByRole("combobox", { name: "Añadir producto", exact: true })
    .focus();
  await tarjeta.getByRole("option", { name: /Faro Toyota/ }).click();
  await tarjeta
    .getByRole("button", { name: /^Unir con Faro Toyota/ })
    .click();
  await expect
    .poll(
      async () =>
        JSON.parse(await readFile(stateFile, "utf8")).pendientes.length,
    )
    .toBe(13);
  expect(JSON.parse(await readFile(stateFile, "utf8")).ventas[0].total).toBe(
    "453",
  );
  await expect(page.locator("article.producto")).toHaveCount(13);
  const directo = page.locator("article.producto").first();
  await directo
    .getByText("Es nuevo: agregarlo al inventario", { exact: true })
    .click();
  await directo.getByLabel("Cuántas tienes hoy", { exact: true }).fill("8");
  await directo.getByLabel("Precio de venta USD", { exact: true }).fill("40");
  await directo
    .getByRole("button", { name: "Agregar al inventario", exact: true })
    .click();
  await expect
    .poll(
      async () =>
        JSON.parse(await readFile(stateFile, "utf8")).pendientes.length,
    )
    .toBe(12);
  expect(
    JSON.parse(await readFile(stateFile, "utf8")).productos.at(-1).disponible,
  ).toBe("8");
  await page.goto(base + "/clientes/nuevo");
  await page
    .getByLabel("Nombre del cliente", { exact: true })
    .fill("Cuenta nueva de prueba");
  await page
    .getByRole("button", {
      name: "Crear cuenta y cargar productos",
      exact: true,
    })
    .click();
  await page.waitForURL(/clientes\/[a-f0-9-]{36}\?accion=cargo/);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Agregar productos a la cuenta" }),
  ).toBeVisible();
  // Separador al inicio: las filas de producto se desplazan una posición.
  await page
    .getByRole("button", { name: "Agregar separador", exact: true })
    .click();
  await page
    .getByLabel("Título del separador fila 1", { exact: true })
    .fill("Cargo 1722");
  await page
    .getByRole("combobox", { name: "Producto o servicio fila 2", exact: true })
    .fill("Pieza para crédito");
  await page.getByLabel("Cantidad fila 2", { exact: true }).fill("3");
  await page.getByLabel("Precio fila 2", { exact: true }).fill("70");
  // Sin pantalla de revisión ni confirmación: un solo botón guarda.
  await expect(
    page.getByRole("button", { name: "Revisar cargo", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Agregar a la cuenta", exact: true })
    .click();
  await page.waitForURL(/clientes\/.*guardado=1/);
  {
    const venta = JSON.parse(await readFile(stateFile, "utf8")).ventas[1];
    expect(venta.lineas[0].seccion).toBe("Cargo 1722");
    // Historial: lista de productos con su separador, no un párrafo.
    await expect(
      page.locator("tr.fila-seccion", { hasText: "Cargo 1722" }),
    ).toBeVisible();
    await expect(
      page.locator("table.hoja-cuenta tr.fila-editable", {
        hasText: "Pieza para crédito",
      }),
    ).toContainText("3");
    await expect(
      page.getByRole("link", { name: "Agregar productos", exact: true }),
    ).toBeVisible();
    await page
      .locator("tr.fila-seccion")
      .screenshot({ path: "/tmp/alexmar-lineas-seccion.png" });
    await page
      .locator("#historial")
      .screenshot({ path: "/tmp/alexmar-lineas-factura.png" });
    // Editar directamente: corregir cantidad y volver al valor original.
    for (const [cantidad, total] of [
      ["2", "140"],
      ["3", "210"],
    ]) {
      const filaProducto = page.locator("table.hoja-cuenta tr.fila-editable", {
        hasText: "Pieza para crédito",
      });
      await filaProducto.hover();
      await filaProducto
        .getByRole("link", { name: "Editar Pieza para crédito", exact: true })
        .click();
      await page.waitForURL(/editar=/);
      await expect(
        page.getByRole("heading", { name: /Editar factura V-/ }),
      ).toBeVisible();
      await page.getByLabel("Cantidad fila 2", { exact: true }).fill(cantidad);
      await page
        .locator("#editar-factura")
        .screenshot({ path: "/tmp/alexmar-editar-factura.png" });
      await page
        .getByRole("button", { name: "Guardar cambios", exact: true })
        .click();
      await page.waitForURL(/clientes\/[a-f0-9-]{36}\?guardado=1/);
      expect(
        JSON.parse(await readFile(stateFile, "utf8")).ventas[1].total,
      ).toBe(total);
    }
  }
  await expect(
    page.getByRole("link", { name: "Cuenta actual", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  // Sin botón "Editar abonos" ni números de factura por carga.
  await expect(
    page.getByRole("link", { name: "Editar abonos", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("#historial")).not.toContainText(/V-0*\d/);
  e = JSON.parse(await readFile(stateFile, "utf8"));
  expect(e.clientes).toHaveLength(2);
  expect(e.ventas[1].condicion).toBe("credito");
  expect(e.ventas[1].total).toBe("210");
  expect(e.ventas[1].pagado).toBe("0");
  await expect(page.getByLabel("Desde", { exact: true })).not.toBeVisible();
  await page.locator("#historial summary", { hasText: "Filtrar" }).click();
  await expect(page.getByLabel("Desde", { exact: true })).toBeVisible();
  await page
    .getByRole("link", { name: "Registrar abono", exact: true })
    .click();
  await page.getByLabel("Monto USD", { exact: true }).fill("50");
  await page.getByLabel("Método", { exact: true }).selectOption("Zelle");
  await page
    .getByRole("button", { name: "Revisar abono", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar abono recibido", exact: true })
    .click();
  await expect
    .poll(
      async () => JSON.parse(await readFile(stateFile, "utf8")).ventas[1].saldo,
    )
    .toBe("160");
  const cuentaActual = e.ventas[1].cliente_id;
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 950 });
    await page.locator("tr.fila-abono").last().hover();
    await page.screenshot({
      path: "/tmp/alexmar-ficha-" + width + ".png",
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const filaAbono = page.locator("tr.fila-abono").last();
  await filaAbono.hover();
  await filaAbono
    .getByRole("button", { name: "Editar abono", exact: true })
    .click();
  const editarAbono = page.getByRole("dialog", {
    name: "Corregir abono",
    exact: true,
  });
  await editarAbono
    .getByLabel("Monto correcto USD", { exact: true })
    .fill("999");
  await editarAbono
    .getByLabel("Método correcto", { exact: true })
    .selectOption("Binance");
  await editarAbono.getByLabel("Referencia", { exact: true }).fill("PRUEBA");
  await editarAbono
    .getByLabel("Motivo de corrección", { exact: true })
    .fill("Se cargó un importe incorrecto de prueba");
  await editarAbono
    .getByRole("button", { name: "Revisar corrección", exact: true })
    .click();
  await editarAbono
    .getByRole("button", { name: "Confirmar corrección", exact: true })
    .click();
  await expect(editarAbono.getByRole("alert")).toContainText("supera");
  await expect(
    editarAbono.getByLabel("Monto correcto USD", { exact: true }),
  ).toHaveValue("999");
  await editarAbono
    .getByLabel("Monto correcto USD", { exact: true })
    .fill("30");
  await editarAbono
    .getByRole("button", { name: "Revisar corrección", exact: true })
    .click();
  await editarAbono
    .getByRole("button", { name: "Confirmar corrección", exact: true })
    .click();
  await expect(editarAbono).not.toBeVisible();
  await expect
    .poll(
      async () => JSON.parse(await readFile(stateFile, "utf8")).ventas[1].saldo,
    )
    .toBe("180");
  expect(JSON.parse(await readFile(stateFile, "utf8")).abonos[0].original).toBe(
    "50",
  );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 950 });
    await page.locator("tr.fila-abono").last().hover();
    await page
      .locator("tr.fila-abono")
      .last()
      .getByRole("button", { name: "Editar abono", exact: true })
      .click();
    if ((await editarAbono.locator("details").getAttribute("open")) === null)
      await editarAbono.getByText(/Historial de correcciones/).click();
    await expect(
      editarAbono.getByText("Se cargó un importe incorrecto de prueba", {
        exact: true,
      }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    await page.screenshot({
      path: "/tmp/alexmar-abonos-" + width + ".png",
      fullPage: true,
    });
    await editarAbono
      .getByRole("button", { name: "Cerrar", exact: true })
      .click();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/clientes/" + cuentaActual);

  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: (d) => Boolean(d.files?.[0]),
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (d) => {
        window.archivoCompartido = {
          tipo: d.files[0].type,
          nombre: d.files[0].name,
          tamano: d.files[0].size,
        };
      },
    });
  });
  await page
    .getByRole("button", { name: "Generar factura", exact: true })
    .click();
  const pdfDialogo = page.getByRole("dialog", {
    name: "Factura del cliente",
    exact: true,
  });
  const ver = pdfDialogo.getByRole("link", { name: "Ver PDF", exact: true });
  await expect(ver).toBeVisible();
  const pdfRuta = await ver.getAttribute("href");
  await page.screenshot({ path: "/tmp/alexmar-factura-dialogo.png" });
  expect(pdfRuta).toMatch(/^\/compartir\/pdf\/[a-f0-9]{64}$/);
  const pdfReal = await page.request.get(base + pdfRuta);
  expect(pdfReal.headers()["content-type"]).toBe("application/pdf");
  expect((await pdfReal.body()).subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdfReal.headers()["cache-control"]).toContain("no-store");
  await expect(
    pdfDialogo.getByRole("link", { name: "Enviar por WhatsApp", exact: true }),
  ).toHaveAttribute("href", /^https:\/\/wa.me\/\?text=/);
  expect(
    decodeURIComponent(
      await pdfDialogo
        .getByRole("link", { name: "Enviar por WhatsApp", exact: true })
        .getAttribute("href"),
    ),
  ).toContain(pdfRuta);
  await pdfDialogo
    .getByRole("button", { name: "Compartir archivo", exact: true })
    .click();
  expect(await page.evaluate(() => window.archivoCompartido.tipo)).toBe(
    "application/pdf",
  );
  await pdfDialogo
    .getByRole("button", { name: "Desactivar enlace", exact: true })
    .click();
  await expect(pdfDialogo).not.toBeVisible();
  expect((await page.request.get(base + pdfRuta)).status()).toBe(404);
  const ajena = await page.request.post(
    base + "/api/clientes/" + cuentaActual + "/documento",
    { headers: { origin: base }, data: { factura: cash } },
  );
  expect(ajena.status()).toBe(404);
  await page.goto(base + "/clientes/" + clienteId);
  await page.getByRole("button", { name: "Editar datos", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Nombre", exact: true })
    .fill("Cliente editado de prueba");
  await page.getByLabel("Teléfono", { exact: true }).fill("000-DEMO");
  await page
    .getByRole("button", { name: "Guardar datos", exact: true })
    .click();
  await expect(page.locator("main h1")).toHaveText("Cliente editado de prueba");
  await expect(
    page.locator(".franja").getByRole("link", { name: /factura|venta/i }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Historial de facturas del cliente", { exact: true }),
  ).toHaveCount(0);
  await page.goto(base + "/clientes");
  const buscar = page.getByLabel("Buscar cliente", { exact: true });
  await buscar.pressSequentially("editado", { delay: 35 });
  await expect(page).toHaveURL(/q=editado/);
  await expect(page.locator("a.producto")).toHaveCount(1);
  await expect(buscar).toBeFocused();
  await expect(buscar).toHaveValue("editado");
  await page.getByRole("link", { name: /Cliente editado de prueba/ }).click();
  await page
    .getByRole("button", { name: "Eliminar cliente", exact: true })
    .click();
  const retiro = page.getByRole("dialog", {
    name: "Eliminar cliente",
    exact: true,
  });
  await retiro.getByRole("checkbox").check();
  await retiro
    .getByRole("button", { name: "Confirmar eliminación", exact: true })
    .click();
  await expect(page).toHaveURL(/\/clientes$/);
  await expect(
    page.getByRole("link", { name: /Cliente editado de prueba/ }),
  ).toHaveCount(0);
  await page.goto(base + "/inventario/22222222-2222-4222-8222-222222222222");
  await page
    .getByRole("button", { name: "Cambiar existencia", exact: true })
    .click();
  const movimiento = page.getByRole("dialog", {
    name: "Cambiar existencia",
    exact: true,
  });
  await expect(
    movimiento.getByRole("radio", { name: "Agregar", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    movimiento.getByRole("radio", { name: "Ajustar por conteo", exact: true }),
  ).toBeVisible();
  await movimiento.getByLabel("Cantidad", { exact: true }).fill("5");
  await movimiento
    .getByLabel("Motivo", { exact: true })
    .fill("Ingreso de prueba");
  await movimiento
    .getByRole("button", { name: "Registrar movimiento", exact: true })
    .click();
  await expect(movimiento).not.toBeVisible();
  await expect(
    page.getByText("Ingreso de prueba", { exact: true }),
  ).toBeVisible();
  expect(
    JSON.parse(await readFile(stateFile, "utf8")).productos[0].disponible,
  ).toBe("15");
  await page
    .getByRole("link", { name: "Registrar venta", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", {
      name: "Producto o servicio fila 1",
      exact: true,
    }),
  ).toHaveValue("Faro Toyota de muestra");
  await page
    .getByRole("button", { name: "Registrar venta", exact: true })
    .click();
  await expect(page).toHaveURL(/\/facturacion\?guardado=1/);
  expect(JSON.parse(await readFile(stateFile, "utf8")).ventas).toHaveLength(3);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(base + "/facturacion/nueva");
    await expect(
      page.getByLabel("Cantidad fila 1", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    await page.screenshot({
      path: "/tmp/alexmar-rapida-" + width + ".png",
      fullPage: true,
      caret: "initial",
    });
    await page.evaluate(
      () => (document.documentElement.dataset.tema = "oscuro"),
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  }
  // Móvil: varios productos en la misma venta; al llenar una fila aparece la siguiente.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/facturacion/nueva");
  await expect(
    page.getByLabel("Cantidad fila 2", { exact: true }),
  ).toBeHidden();
  await page
    .getByRole("combobox", { name: "Producto o servicio fila 1", exact: true })
    .fill("Antena Milan");
  await page.getByLabel("Precio fila 1", { exact: true }).fill("8");
  await expect(
    page.getByLabel("Cantidad fila 2", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Producto o servicio fila 2", exact: true })
    .fill("Goma de pedal");
  await page.getByLabel("Precio fila 2", { exact: true }).fill("3");
  await page
    .getByRole("combobox", { name: "Producto o servicio fila 3", exact: true })
    .fill("Antena PSTEL");
  await page.getByLabel("Precio fila 3", { exact: true }).fill("6");
  await page.locator("h2", { hasText: "Productos y servicios" }).click();
  await expect(
    page.getByRole("button", { name: "Registrar venta (3 productos)" }),
  ).toBeVisible();
  await expect(page.locator(".rapida-total")).toContainText("17");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await page.screenshot({
    path: "/tmp/alexmar-rapida-varios-390.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/facturacion/" + cash);
  const facturaAntes = JSON.parse(await readFile(stateFile, "utf8")).ventas[0];
  await page
    .getByRole("button", { name: "Pasar a crédito", exact: true })
    .click();
  const credito = page.getByRole("dialog", {
    name: "Pasar factura a crédito",
    exact: true,
  });
  await credito
    .getByLabel("Nombre del cliente", { exact: true })
    .fill("Cliente conversión de prueba");
  await credito
    .getByRole("checkbox", { name: /Confirmo que el cobro/ })
    .check();
  await credito
    .getByRole("button", { name: "Revisar cambio a crédito", exact: true })
    .click();
  expect(
    JSON.parse(await readFile(stateFile, "utf8")).ventas[0].condicion,
  ).toBe("contado");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await page.screenshot({
    path: "/tmp/alexmar-pasar-credito-390.png",
    fullPage: true,
  });
  await credito
    .getByRole("button", { name: "Confirmar y pasar a crédito", exact: true })
    .click();
  await expect(
    page.getByText("Esta factura se pasó a crédito.", { exact: true }),
  ).toBeVisible();
  const convertido = JSON.parse(await readFile(stateFile, "utf8"));
  expect(convertido.ventas).toHaveLength(3);
  expect(convertido.ventas[0].pagado).toBe("0");
  expect(convertido.ventas[0].saldo).toBe("453");
  expect(convertido.ventas[0].numero).toBe(facturaAntes.numero);
  expect(convertido.ventas[0].lineas).toEqual(facturaAntes.lineas);
  await page
    .getByRole("link", {
      name: /Ver cuenta e historial de Cliente conversión de prueba/,
    })
    .click();
  await expect(page.locator("main h1")).toHaveText(
    "Cliente conversión de prueba",
  );
  // Ventas: control del día, búsqueda sin salir de ventas, D/S/M/A y tienda.
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + "/facturacion");
    await expect(page.getByText(/DINERO QUE ENTRÓ/)).toBeVisible();
    const balance = page.locator(".ventas-balance");
    await expect(balance).toContainText("Ingresos");
    await expect(balance).toContainText("Egresos");
    await expect(balance).toContainText("Queda");
    await expect(
      page.getByRole("heading", { name: /Vendido de contado/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Salió a crédito/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Abonos recibidos/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Cuadre de caja" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    await page.screenshot({
      path: "/tmp/alexmar-ventas-" + width + ".png",
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("navigation", { name: "Periodo" })
    .getByRole("link", { name: "S", exact: true })
    .click();
  await page.waitForURL(/v=s/);
  await expect(
    page
      .getByRole("navigation", { name: "Periodo" })
      .getByRole("link", { name: "S", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page
    .getByRole("navigation", { name: "Tienda" })
    .getByRole("link", { name: "Las dos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Comparación por tienda/ }),
  ).toBeVisible();
  await page.getByText("Buscar en ventas anteriores", { exact: true }).click();
  await page.getByLabel("Buscar en ventas anteriores").fill("faro toyota");
  await expect(
    page.getByRole("heading", { name: /Ventas anteriores de “faro toyota”/ }),
  ).toBeVisible();
  await expect(page.locator(".ventas-fila").first()).toContainText(
    "Faro Toyota de muestra",
  );
  expect(new URL(page.url()).pathname).toBe("/facturacion");
  await page.screenshot({
    path: "/tmp/alexmar-ventas-busqueda.png",
    fullPage: true,
  });
  // Vender desde el buscador principal: abre una venta nueva con ese producto, nunca una factura vieja.
  await page.goto(base + "/facturacion");
  await page.getByRole("combobox", { name: "Vender un producto" }).fill("faro");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("option", { name: /Faro Toyota de muestra/ }),
  ).toBeVisible();
  await page.screenshot({ path: "/tmp/alexmar-vender-390.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("option", { name: /Faro Toyota de muestra/ }).click();
  await page.waitForURL(/\/facturacion\/nueva\?producto=/);
  await expect(
    page.getByRole("combobox", {
      name: "Producto o servicio fila 1",
      exact: true,
    }),
  ).toHaveValue("Faro Toyota de muestra");
  await expect(
    page.getByLabel("Cantidad fila 2", { exact: true }),
  ).toBeVisible();
  // Producto que no está en el inventario: se vende igual y queda en «Productos por revisar».
  await page.goto(base + "/facturacion");
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("combobox", { name: "Vender un producto" })
    .fill("Antena Milan");
  await expect(page.getByText("No está en el inventario.")).toBeVisible();
  await page.screenshot({ path: "/tmp/alexmar-vender-nuevo-390.png" });
  await page
    .getByRole("button", { name: /Vender «Antena Milan» aunque no esté/ })
    .click();
  await page.waitForURL(/\/facturacion\/nueva\?nombre=/);
  await expect(
    page.getByRole("combobox", {
      name: "Producto o servicio fila 1",
      exact: true,
    }),
  ).toHaveValue("Antena Milan");
  await expect(page.getByText("Pendiente de inventario").first()).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Gastos del negocio: se anotan desde Ventas y restan en caja.
  await page.goto(base + "/facturacion");
  await page.getByRole("button", { name: "Registrar gasto" }).click();
  const gastoDialogo = page.getByRole("dialog", { name: "Registrar gasto" });
  await gastoDialogo
    .getByLabel("¿En qué se gastó?")
    .fill("Pan para la merienda");
  await gastoDialogo.getByLabel("Monto USD").fill("2,5");
  await gastoDialogo.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(gastoDialogo).not.toBeVisible();
  await expect(page.getByText("Pan para la merienda")).toBeVisible();
  expect(JSON.parse(await readFile(stateFile, "utf8")).gastos[0].monto).toBe(
    "2.5",
  );
  await page.screenshot({
    path: "/tmp/alexmar-gastos-1440.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Quitar gasto Pan para la merienda" })
    .click();
  await page.getByRole("button", { name: "Quitar", exact: true }).click();
  await expect(page.getByText("Pan para la merienda")).toHaveCount(0);
  // Cambiar de tienda desde la franja superior.
  await page
    .locator(".tienda-actual")
    .getByRole("button", { name: "Pueblo Llano" })
    .click();
  await expect(
    page.locator(".tienda-actual button[aria-pressed=true]"),
  ).toHaveText("Pueblo Llano");
  await writeFile(rolFile, JSON.stringify("lectura"));
  const denegado = await page.request.post(base + "/api/facturacion/rapida", {
    headers: { origin: base },
    data: {},
  });
  expect(denegado.status()).toBe(403);
  expect(
    (
      await page.request.post(base + "/api/facturacion/credito", {
        headers: { origin: base },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post(base + "/api/clientes/abonos/corregir", {
        headers: { origin: base },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.get(
        base + "/api/clientes/abonos/historial?tipo=cuenta&id=" + clienteId,
      )
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post(base + "/api/gestion", {
        headers: { origin: base },
        data: { accion: "retirar_cliente", datos: { id: clienteId } },
      })
    ).status(),
  ).toBe(403);
  await page.goto(base + "/inventario/pendientes");
  await expect(
    page.getByRole("heading", { name: "Productos por revisar", exact: true }),
  ).toHaveCount(0);
  expect(errores).toEqual([]);
  console.log(
    "Facturación rápida: 15/20 filas, teclado, catálogo/precio editable, productos pendientes con alta directa y stock real, servicio, búsqueda viva, editar/retirar cliente, entrada de existencias, venta desde inventario, contado sin cuenta, crédito con alta, abono/corrección con original intacto, error sin perder campos, historial, PDF real compartido/WhatsApp, revocación, factura ajena denegada, contado a crédito sin nueva venta, permisos y 1440/390. Backend simulado.",
  );
} catch (e) {
  console.error(logs.slice(-3500));
  if (browser?.contexts()[0]?.pages()[0])
    console.error(
      (
        await browser.contexts()[0].pages()[0].locator("body").innerText()
      ).slice(0, 2500),
    );
  throw e;
} finally {
  await browser?.close();
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {}
  await new Promise((r) => child.once("exit", r));
  await rm(dir, { recursive: true, force: true });
}
