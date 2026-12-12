// Acomoda una nota (fragmentos con formato) en líneas y páginas para dibujarla
// como imagen. No usa el navegador: recibe una función que mide el texto.
import type { FragmentoNota } from "./notas";

export type EstiloTrozo = Omit<FragmentoNota, "texto">;
export type Trozo = EstiloTrozo & { texto: string; x: number; ancho: number };
export type LineaNota = Trozo[];
export type Medidor = (texto: string, estilo: EstiloTrozo) => number;

/** Separa cada fragmento en palabras, espacios y saltos de línea, sin perder su estilo. */
function piezas(fragmentos: FragmentoNota[]) {
  const salida: { texto: string; estilo: EstiloTrozo }[] = [];
  for (const { texto, ...estilo } of fragmentos)
    for (const p of texto.replace(/\r\n?/g, "\n").split(/(\n|[ \t]+)/))
      if (p) salida.push({ texto: p.replace(/\t/g, "    "), estilo });
  return salida;
}

/**
 * Reparte el texto en líneas que caben en `anchoMax`. Respeta los saltos de
 * línea de la nota, no deja espacios al inicio de una línea y corta por letras
 * las palabras más largas que toda la línea.
 */
export function acomodarNota(
  fragmentos: FragmentoNota[],
  anchoMax: number,
  medir: Medidor,
): LineaNota[] {
  const lineas: LineaNota[] = [[]];
  let x = 0;
  const nueva = () => {
    // Quita espacios sobrantes al final de la línea terminada.
    const l = lineas[lineas.length - 1];
    while (l.length && !l[l.length - 1].texto.trim()) l.pop();
    lineas.push([]);
    x = 0;
  };
  const poner = (texto: string, estilo: EstiloTrozo, ancho: number) => {
    lineas[lineas.length - 1].push({ ...estilo, texto, x, ancho });
    x += ancho;
  };
  for (const { texto, estilo } of piezas(fragmentos)) {
    if (texto === "\n") {
      nueva();
      continue;
    }
    const ancho = medir(texto, estilo);
    if (!texto.trim()) {
      if (x > 0 && x + ancho <= anchoMax) poner(texto, estilo, ancho);
      continue;
    }
    if (x + ancho <= anchoMax) {
      poner(texto, estilo, ancho);
      continue;
    }
    if (x > 0) nueva();
    if (ancho <= anchoMax) {
      poner(texto, estilo, ancho);
      continue;
    }
    // Palabra más larga que la línea completa: se corta por letras.
    let resto = Array.from(texto);
    while (resto.length) {
      let n = resto.length;
      while (n > 1 && medir(resto.slice(0, n).join(""), estilo) > anchoMax - x)
        n--;
      const parte = resto.slice(0, n).join("");
      poner(parte, estilo, medir(parte, estilo));
      resto = resto.slice(n);
      if (resto.length) nueva();
    }
  }
  const ultima = lineas[lineas.length - 1];
  while (ultima.length && !ultima[ultima.length - 1].texto.trim()) ultima.pop();
  // Sin líneas vacías sobrantes al final.
  while (lineas.length > 1 && !lineas[lineas.length - 1].length) lineas.pop();
  return lineas;
}

/** Agrupa las líneas en páginas de como mucho `porPagina` líneas. */
export function paginarLineas(lineas: LineaNota[], porPagina: number) {
  const paginas: LineaNota[][] = [];
  for (let i = 0; i < lineas.length; i += porPagina)
    paginas.push(lineas.slice(i, i + porPagina));
  return paginas.length ? paginas : [[]];
}

/** Nombre de archivo seguro para la imagen: «nota-pedido-de-luces-1.png». */
export function nombreImagenNota(titulo: string, pagina = 1, total = 1) {
  const base =
    titulo
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "alexmar";
  return `nota-${base}${total > 1 ? "-" + pagina : ""}.png`;
}
