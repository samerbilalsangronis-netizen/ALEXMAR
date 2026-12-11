"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { COOKIE_TIENDA, tiendaDeCookie } from "@/lib/tiendas";
export async function elegirTienda(f: FormData) {
  const t = tiendaDeCookie(String(f.get("tienda") || ""));
  if (!t) return;
  (await cookies()).set(COOKIE_TIENDA, t, {
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  revalidatePath("/", "layout");
}
