/**
 * Clima para el asistente: pronóstico de MET Norway (api.met.no, gratis también
 * para uso comercial, datos CC BY 4.0) en la tienda donde se trabaja.
 */
export const LUGARES = {
  tovar: { nombre: "Tovar", lat: 8.33, lon: -71.75, altitud: 950 },
  pueblo_llano: {
    nombre: "Pueblo Llano",
    lat: 8.92,
    lon: -70.66,
    altitud: 2200,
  },
} as const;

const CIELO: [RegExp, string][] = [
  [/thunder/, "con tormenta"],
  [/heavyrain/, "con lluvia fuerte"],
  [/rain|sleet/, "con lluvia"],
  [/fog/, "con neblina"],
  [/cloudy/, "nublado"],
  [/partlycloudy/, "parcialmente nublado"],
  [/fair/, "casi despejado"],
  [/clearsky/, "despejado"],
];

function cielo(codigo: string) {
  // "partlycloudy" contiene "cloudy": se revisa primero.
  if (/partlycloudy/.test(codigo)) return "parcialmente nublado";
  return CIELO.find(([re]) => re.test(codigo))?.[1] ?? "";
}

type Serie = {
  time: string;
  data: {
    instant: { details: { air_temperature?: number } };
    next_1_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
    next_6_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
  };
};

/** Frase corta con la temperatura actual, el cielo y la máxima/mínima de las próximas 12 horas. */
export function textoClima(datos: unknown, lugar: string): string {
  const serie = (datos as { properties?: { timeseries?: Serie[] } })?.properties
    ?.timeseries;
  if (!Array.isArray(serie) || !serie.length)
    throw new Error("Sin datos de clima.");
  const ahora = serie[0].data;
  const t = ahora.instant.details.air_temperature;
  if (typeof t !== "number") throw new Error("Sin temperatura.");
  const prox = serie.slice(0, 12);
  const temps = prox
    .map((x) => x.data.instant.details.air_temperature)
    .filter((x): x is number => typeof x === "number");
  const max = Math.round(Math.max(...temps)),
    min = Math.round(Math.min(...temps));
  const codigo =
    ahora.next_1_hours?.summary?.symbol_code ||
    ahora.next_6_hours?.summary?.symbol_code ||
    "";
  const lluvia = prox.some(
    (x) =>
      (x.data.next_1_hours?.details?.precipitation_amount ?? 0) >= 0.5 ||
      /rain|thunder/.test(x.data.next_1_hours?.summary?.symbol_code ?? ""),
  );
  const desc = cielo(codigo);
  return (
    `En ${lugar} hay ${Math.round(t)} grados${desc ? ", " + desc : ""}. ` +
    `En las próximas horas entre ${min} y ${max} grados` +
    (lluvia ? ", y puede llover." : ", sin lluvia prevista.")
  );
}

/** "Son las 3:25 de la tarde del domingo 14 de diciembre." (hora de Venezuela). */
export function textoHora(fecha = new Date()): string {
  const partes = new Intl.DateTimeFormat("es-VE", {
    timeZone: "America/Caracas",
    hour: "numeric",
    minute: "2-digit",
    hour12: false,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).formatToParts(fecha);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const h24 = Number(v("hour")) % 24,
    min = v("minute");
  const h12 = h24 % 12 || 12;
  const momento =
    h24 < 12 ? "de la mañana" : h24 < 19 ? "de la tarde" : "de la noche";
  return `${h12 === 1 ? "Es la" : "Son las"} ${h12}:${min} ${momento} del ${v("weekday")} ${v("day")} de ${v("month")}.`;
}
