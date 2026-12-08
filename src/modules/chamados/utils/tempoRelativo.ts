/*
 * "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias"; de uma semana para
 * trás, a data curta ("12/11"; outro ano, "12/11/2025"). Usado onde a tela
 * é estreita (cartões do celular, conversa) -- a data e hora completas vão
 * no title para quem quiser conferir.
 */
export function formatarTempoRelativo(valorIso: string, agora: Date = new Date()): string {
  const data = new Date(valorIso);
  const minutos = Math.floor((agora.getTime() - data.getTime()) / 60_000);

  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;

  const dias = Math.floor(horas / 24);
  if (dias === 1) return "ontem";
  if (dias < 7) return `há ${dias} dias`;

  return data.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    ...(data.getFullYear() !== agora.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function formatarDataHoraCompleta(valorIso: string): string {
  return new Date(valorIso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
