"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sesion } from "@/lib/supabase";

const RUTA = "/inventario/repetidos";

function volver(f: FormData, extra: Record<string, string>) {
  const p = new URLSearchParams();
  for (const k of ["parecido", "ver", "pagina"]) {
    const v = String(f.get(k) || "");
    if (v) p.set(k, v);
  }
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return RUTA + "?" + p;
}

async function llamar(nombre: string, params: unknown) {
  const { db, perfil } = await sesion();
  if (perfil.rol !== "administrador")
    throw new Error(
      "Solo el personal administrativo puede limpiar el inventario.",
    );
  const { error } = await db.rpc(nombre, { p: params });
  if (error) throw new Error(error.message);
}

async function ejecutar(
  f: FormData,
  trabajo: () => Promise<void>,
  aviso: string,
) {
  try {
    await trabajo();
    revalidatePath("/inventario");
    revalidatePath(RUTA);
  } catch (e) {
    redirect(
      volver(f, {
        error: e instanceof Error ? e.message : "No se pudo guardar.",
      }),
    );
  }
  redirect(volver(f, { aviso }));
}

export async function enviarPapelera(f: FormData) {
  const id = String(f.get("id") || "");
  await ejecutar(
    f,
    () => llamar("papelera_producto", { id, enviar: true, motivo: "Repetido" }),
    "papelera",
  );
}

export async function restaurarProducto(f: FormData) {
  const id = String(f.get("id") || "");
  await ejecutar(
    f,
    () => llamar("papelera_producto", { id, enviar: false }),
    "restaurado",
  );
}

// "No son repetidos": marca todos los pares del grupo para que no vuelvan a salir.
export async function descartarGrupo(f: FormData) {
  const pares = f.getAll("par").map(String);
  await ejecutar(
    f,
    async () => {
      for (const par of pares) {
        const [a, b] = par.split(":");
        await llamar("descartar_repetidos", { a, b });
      }
    },
    "descartado",
  );
}

// Botón «Eliminar» de la lista de Inventario (p. ej. productos pendientes de precio).
// Envía el producto a la papelera: se puede restaurar desde Productos repetidos → Papelera.
export async function eliminarDesdeLista(
  id: string,
): Promise<{ error?: string }> {
  try {
    await llamar("papelera_producto", {
      id,
      enviar: true,
      motivo: "Eliminado desde Inventario",
    });
    revalidatePath("/inventario");
    revalidatePath(RUTA);
    return {};
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "No se pudo eliminar.",
    };
  }
}
