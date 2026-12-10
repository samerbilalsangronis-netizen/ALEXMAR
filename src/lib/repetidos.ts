// Agrupa los pares de posibles repetidos que devuelve productos_repetidos (SQL 027).
// Si A se parece a B y B a C, los tres quedan en el mismo grupo.
export type ParRepetido = {
  a: string;
  b: string;
  motivo: string;
  parecido: number | string;
};
export type ProductoRepetido = {
  id: string;
  nombre: string;
  referencia?: string;
  marca?: string;
  categoria?: string;
  precio?: number | string | null;
  fisico?: number | string;
  disponible?: number | string;
  ventas?: number;
  compras?: number;
  creado?: string;
};
export type GrupoRepetidos<P extends ProductoRepetido = ProductoRepetido> = {
  productos: P[];
  pares: ParRepetido[];
  parecido: number;
  motivos: string[];
};

export function agruparRepetidos<P extends ProductoRepetido>(
  pares: ParRepetido[],
  productos: P[],
): GrupoRepetidos<P>[] {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const padre = new Map<string, string>();
  const raiz = (x: string): string => {
    let r = x;
    while (padre.get(r) !== r) r = padre.get(r)!;
    let y = x;
    while (padre.get(y) !== r) {
      const s = padre.get(y)!;
      padre.set(y, r);
      y = s;
    }
    return r;
  };
  const validos = pares.filter((p) => porId.has(p.a) && porId.has(p.b));
  for (const p of validos) {
    if (!padre.has(p.a)) padre.set(p.a, p.a);
    if (!padre.has(p.b)) padre.set(p.b, p.b);
    const ra = raiz(p.a),
      rb = raiz(p.b);
    if (ra !== rb) padre.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  }
  const grupos = new Map<string, GrupoRepetidos<P>>();
  for (const p of validos) {
    const r = raiz(p.a);
    let g = grupos.get(r);
    if (!g) {
      g = { productos: [], pares: [], parecido: 0, motivos: [] };
      grupos.set(r, g);
    }
    g.pares.push(p);
    g.parecido = Math.max(g.parecido, Number(p.parecido));
    if (!g.motivos.includes(p.motivo)) g.motivos.push(p.motivo);
  }
  for (const id of padre.keys())
    grupos.get(raiz(id))!.productos.push(porId.get(id)!);
  const lista = [...grupos.values()];
  for (const g of lista)
    g.productos.sort(
      (x, y) =>
        x.nombre.localeCompare(y.nombre, "es") || (x.id < y.id ? -1 : 1),
    );
  return lista.sort(
    (x, y) =>
      y.parecido - x.parecido ||
      x.productos[0].nombre.localeCompare(y.productos[0].nombre, "es"),
  );
}
