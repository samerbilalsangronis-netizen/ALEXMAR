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
        subtitulo="Pide un precio o carga un producto a un cliente con la voz. Nada se guarda sin confirmar."
      />
      <AsistenteVoz nombre={perfil.nombre.split(" ")[0]} />
    </>
  );
}
