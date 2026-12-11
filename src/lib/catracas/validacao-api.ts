import { ValidationError } from "@/lib/auth/errors";
import { optionalInteger } from "@/lib/auth/validation";

import { ErroCatraca } from "./topdata-cliente";

/* Intervalo automático: vazio/null = só manual. */
export function lerIntervaloMinutos(valor: unknown): number | null {
  if (valor === undefined || valor === null || valor === "") return null;
  return optionalInteger(valor, "intervalo automático", 0);
}

export function lerEmpresas(valor: unknown): string[] {
  if (!Array.isArray(valor) || valor.some((item) => typeof item !== "string")) {
    throw new ValidationError("Informe as empresas da catraca.");
  }
  return valor as string[];
}

/* Coleta automática de passagens: vazio/null = só junto com a sincronização ou pelo botão. */
export function lerIntervaloPassagens(valor: unknown): number | null {
  if (valor === undefined || valor === null || valor === "") return null;
  return optionalInteger(valor, "coleta automática de passagens", 0);
}

/* Erro da catraca (não respondeu, senha errada, recusou) é problema de configuração, não bug: vira 400 com a mensagem. */
export function erroDeUsuario(error: unknown): string | null {
  if (error instanceof ValidationError || error instanceof ErroCatraca) return error.message;
  return null;
}
