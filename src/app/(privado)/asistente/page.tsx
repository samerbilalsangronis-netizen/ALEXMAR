import { notFound } from "next/navigation";
import { Cabecera } from "@/components/comunes";
import { AsistenteVoz } from "@/components/asistente-voz";
import { sesion } from "@/lib/supabase";
export default async function Asistente() {
  const { perfil } = await sesion();
  if (!["administrador", "ventas"].includes(perfil.rol)) notFound();
  return (
    <>
      <Cabecera
        titulo="Asistente Alex"
        subtitulo="Pide precios, lo que hay en inventario o la cuenta de un cliente, o carga un producto a un cliente. Nada se guarda sin confirmar."
      />
      <AsistenteVoz nombre={perfil.nombre.split(" ")[0]} />
    </>
  );
}
