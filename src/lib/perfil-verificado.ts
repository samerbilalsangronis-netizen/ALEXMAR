/**
 * El proxy ya consulta mi_perfil en cada página. Para no repetir esa consulta (ni
 * la verificación del usuario) en el diseño, el proxy pasa el perfil comprobado en
 * esta cabecera interna. El proxy siempre borra la que llegue del navegador, así
 * que solo puede contener lo que él mismo verificó.
 */
export const CABECERA_PERFIL = "x-alexmar-perfil-verificado";

export type PerfilSesion = {
  id: string;
  nombre: string;
  rol: string;
  bloqueado?: boolean;
  version_accesos?: number;
};

export function leerPerfilVerificado(
  valor: string | null | undefined,
): PerfilSesion | null {
  if (!valor) return null;
  try {
    const p = JSON.parse(decodeURIComponent(valor));
    if (
      p &&
      typeof p.id === "string" &&
      typeof p.nombre === "string" &&
      typeof p.rol === "string"
    )
      return p as PerfilSesion;
  } catch {
    /* Cabecera dañada: se vuelve a consultar el perfil. */
  }
  return null;
}
