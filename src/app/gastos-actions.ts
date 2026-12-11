"use server";
import { revalidatePath } from "next/cache";
import { sesion } from "@/lib/supabase";
export async function registrarGasto(p: {
  id: string;
  monto: string;
  concepto: string;
  metodo: string;
}) {
  const { db } = await sesion();
  const { error } = await db.rpc("registrar_gasto", { p });
  if (error) return { error: error.message };
  revalidatePath("/facturacion");
  return { error: "" };
}
export async function quitarGasto(id: string) {
  const { db } = await sesion();
  const { error } = await db.rpc("quitar_gasto", { p_id: id });
  if (error) return { error: error.message };
  revalidatePath("/facturacion");
  return { error: "" };
}
