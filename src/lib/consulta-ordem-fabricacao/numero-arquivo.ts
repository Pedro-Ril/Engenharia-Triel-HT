/*
 * Número do equipamento no nome da planilha da ordem de fabricação.
 *
 * Os nomes foram digitados à mão ao longo de anos, sem padrão único:
 *   "N.11509 - 19t.06c. - Transportes Edivan Ltda.xlsx"
 *   "Agrosuper .n. 3222.xlsx"            "Sebastião Donizete - n. 2984.xlsm"
 *   "Ciber Equipamentos Rodoviários nº 1113.xlsx"
 *   "Agricola Super Ltda. n°2805.xlsx"   "RL Transportes Ltda. N°2656 RT-1436.xlsx"
 *   "Usitec - OSI-6942.xls"              "Agroceres OSI 6230.xls"
 *
 * Por isso o número só vale quando vem logo depois de uma marca ("n",
 * "nº", "n°", "n.", "OSI"), e a marca não pode ser o fim de outra palavra
 * (o "n" de "Transportes Edivan 2020" não conta). "N. TRIEL-2629" também
 * vale. Números soltos no meio do nome ("19t.06c", "1500 - Ciber",
 * "RT-1436") ficam de fora de propósito: dariam falso positivo.
 *
 * Só quando o nome não tem marca nenhuma, vale o número no fim do nome
 * ("RM transportes - 2517", "Nutripar Ltda. 284") -- menos datas como
 * "19.07.07" ou "09.09.2022" (número colado em outro por ponto/traço).
 * Medido nos ~23 mil nomes reais da pasta: ~99% reconhecidos. Arquivo pura
 * (sem servidor), testada em numero-arquivo.test.ts.
 */

/* "N, 10539" (vírgula no lugar do ponto) e "n.O31" (letra O no lugar do zero) também aparecem. */
const MARCA_NUMERO =
  /(?:^|[^\p{L}\d])(?:n\s*[º°o]|n|osi)\s*[.,:-]?\s*[.,:-]?\s*(?:triel\s*-?\s*)?(?:o(?=\d))?(\d{1,7})(?!\d)/giu;
const NUMERO_NO_FIM = /(?<!\d[.\-/])(?:^|(?<=[\s\-_.]))(\d{2,7})\s*$/u;

/* Todos os números marcados no nome (sem extensão), sem zeros à esquerda e sem repetir. */
export function numerosNoNomeArquivo(nomeArquivo: string): string[] {
  const semExtensao = nomeArquivo.replace(/\.[^.]+$/, "");
  const numeros = new Set<string>();

  for (const encontrado of semExtensao.matchAll(MARCA_NUMERO)) {
    numeros.add(String(Number(encontrado[1])));
  }

  if (numeros.size === 0) {
    const noFim = semExtensao.match(NUMERO_NO_FIM);
    if (noFim) numeros.add(String(Number(noFim[1])));
  }

  return [...numeros];
}

/* O que o usuário digitou, no mesmo formato de numerosNoNomeArquivo (null = inválido). */
export function normalizarNumeroDigitado(valor: string): string | null {
  const limpo = valor.trim().replace(/^(?:n\s*[º°o.]?|osi)\s*[.:-]?\s*/iu, "");
  if (!/^\d{1,7}$/.test(limpo)) return null;
  return String(Number(limpo));
}

/* Só planilhas; "~$..." é o arquivo de trava que o Excel deixa enquanto alguém tem a planilha aberta. */
export function ehPlanilhaDeOrdem(nomeArquivo: string): boolean {
  return /\.(xlsx|xlsm|xls)$/i.test(nomeArquivo) && !nomeArquivo.startsWith("~$");
}
