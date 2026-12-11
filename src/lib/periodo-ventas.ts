// Periodo del control de ventas: día, semana (lunes a domingo), mes o año, en hora de Caracas.
export type Vista = "d" | "s" | "m" | "a";
export const VISTAS: { id: Vista; letra: string; nombre: string }[] = [
  { id: "d", letra: "D", nombre: "Día" },
  { id: "s", letra: "S", nombre: "Semana" },
  { id: "m", letra: "M", nombre: "Mes" },
  { id: "a", letra: "A", nombre: "Año" },
];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(s + "T00:00:00Z");

export function hoyCaracas(ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}
export function vistaValida(v: unknown): Vista {
  return v === "s" || v === "m" || v === "a" ? v : "d";
}
export function periodo(vista: Vista, fecha: string | undefined, hoy: string) {
  const base =
    fecha && ISO.test(fecha) && !isNaN(utc(fecha).getTime()) ? fecha : hoy;
  const d = utc(base);
  let desde: Date, hasta: Date;
  if (vista === "s") {
    const dia = (d.getUTCDay() + 6) % 7; // lunes = 0
    desde = new Date(d);
    desde.setUTCDate(d.getUTCDate() - dia);
    hasta = new Date(desde);
    hasta.setUTCDate(desde.getUTCDate() + 6);
  } else if (vista === "m") {
    desde = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    hasta = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  } else if (vista === "a") {
    desde = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    hasta = new Date(Date.UTC(d.getUTCFullYear(), 11, 31));
  } else {
    desde = hasta = d;
  }
  return { fecha: base, desde: iso(desde), hasta: iso(hasta) };
}
/** Fecha de referencia del periodo anterior (-1) o siguiente (+1). */
export function mover(vista: Vista, fecha: string, paso: 1 | -1) {
  const d = utc(fecha);
  if (vista === "d") d.setUTCDate(d.getUTCDate() + paso);
  else if (vista === "s") d.setUTCDate(d.getUTCDate() + 7 * paso);
  else if (vista === "m")
    return iso(
      new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + paso, 1)),
    );
  else return iso(new Date(Date.UTC(d.getUTCFullYear() + paso, 0, 1)));
  return iso(d);
}
const f = (o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-VE", { timeZone: "UTC", ...o });
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function titulo(
  vista: Vista,
  desde: string,
  hasta: string,
  hoy: string,
) {
  const a = utc(desde),
    b = utc(hasta);
  if (vista === "d") {
    if (desde === hoy)
      return "Hoy, " + f({ day: "numeric", month: "long" }).format(a);
    return mayus(
      f({ weekday: "long", day: "numeric", month: "long" }).format(a),
    );
  }
  if (vista === "s")
    return (
      f({ day: "numeric", month: "short" }).format(a) +
      " – " +
      f({ day: "numeric", month: "short", year: "numeric" }).format(b)
    );
  if (vista === "m")
    return mayus(f({ month: "long", year: "numeric" }).format(a));
  return String(a.getUTCFullYear());
}
/** Cuándo, dentro de una lista: hora si es un día, fecha y hora si es más largo. */
export function cuando(v: string, vista: Vista) {
  const d = new Date(v);
  const hora = new Intl.DateTimeFormat("es-VE", {
    timeZone: "America/Caracas",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
  if (vista === "d") return hora;
  return (
    new Intl.DateTimeFormat("es-VE", {
      timeZone: "America/Caracas",
      day: "numeric",
      month: "short",
    }).format(d) +
    " · " +
    hora
  );
}
