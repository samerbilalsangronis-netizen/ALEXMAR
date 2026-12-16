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
        subtitulo="Pide precios, inventario, la cuenta de un cliente o cómo van tus números; conversa y recuerda lo que le pidas. También carga, abona, vende y anota gastos; nada se guarda sin confirmar."
      />
      <AsistenteVoz nombre={perfil.nombre.split(" ")[0]} />
    </>
  );
}
