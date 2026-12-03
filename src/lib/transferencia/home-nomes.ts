/*
 * Regras puras da gravação na pasta pessoal (home), sem acesso a disco,
 * banco ou AD -- testadas em home-nomes.test.ts.
 *
 * As pastas em \\SERVIDORGERAL\homes têm o nome da conta do NAS, que é o
 * nome da pessoa ("Pedro Ril"), não o login do AD (pedro.ril). Nem
 * sempre bate com o nome de exibição ("Pedro Henrique Ril"): o mais comum
 * é o primeiro nome + sobrenome do AD. Quando nenhum candidato bate, o
 * administrador vincula a pasta à mão.
 */

export const SUBPASTA_TRANSFERENCIAS = "Transferências Portal";

export function normalizarNome(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function palavras(texto: string | null): string[] {
  return (texto ?? "").trim().split(/\s+/).filter(Boolean);
}

/* Em ordem de preferência; só nomes com pelo menos duas palavras (uma palavra só casaria pastas genéricas como "Almox"). */
export function candidatosNomePasta(nomes: {
  nome: string | null;
  sobrenome: string | null;
  nomeExibicao: string | null;
}): string[] {
  const nome = palavras(nomes.nome);
  const sobrenome = palavras(nomes.sobrenome);
  const exibicao = palavras(nomes.nomeExibicao);

  const candidatos = [
    nome.length && sobrenome.length ? `${nome[0]} ${sobrenome.join(" ")}` : "",
    nome.length && sobrenome.length ? `${nome[0]} ${sobrenome[sobrenome.length - 1]}` : "",
    exibicao.join(" "),
    nome.length && sobrenome.length ? `${nome.join(" ")} ${sobrenome.join(" ")}` : "",
    exibicao.length > 1 ? `${exibicao[0]} ${exibicao[exibicao.length - 1]}` : "",
  ];

  const vistos = new Set<string>();
  const resultado: string[] = [];
  for (const candidato of candidatos) {
    const normalizado = normalizarNome(candidato);
    if (!normalizado.includes(" ") || vistos.has(normalizado)) continue;
    vistos.add(normalizado);
    resultado.push(normalizado);
  }
  return resultado;
}

/* Primeiro candidato que corresponde a uma pasta existente (comparação sem acento e sem caixa). Devolve o nome real da pasta. */
export function escolherPastaAutomatica(candidatos: string[], pastas: string[]): string | null {
  const porNome = new Map<string, string>();
  for (const pasta of pastas) {
    const chave = normalizarNome(pasta);
    /* Duas pastas com o mesmo nome normalizado: ambíguo, nenhuma das duas vale no automático. */
    porNome.set(chave, porNome.has(chave) ? "" : pasta);
  }
  for (const candidato of candidatos) {
    const pasta = porNome.get(candidato);
    if (pasta) return pasta;
  }
  return null;
}

/* Nome de pasta vindo de fora (vínculo do admin): tem que ser um filho direto, nunca um caminho. */
export function nomePastaValido(nome: string): boolean {
  return (
    nome.length > 0 &&
    nome.length <= 260 &&
    !/[\\/:*?"<>|\u0000-\u001f]/.test(nome) &&
    nome !== "." &&
    nome !== ".." &&
    !nome.startsWith("#") &&
    !nome.startsWith("@")
  );
}

const NOMES_RESERVADOS_WINDOWS = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/*
 * Nome original do arquivo, só que seguro para gravar no Windows/SMB:
 * sem pasta (o navegador às vezes manda "C:\fakepath\..." ou um caminho
 * relativo), sem caracteres proibidos, sem ponto/espaço no fim e sem
 * nome reservado (CON, NUL...).
 */
export function nomeArquivoSeguro(nomeOriginal: string): string {
  const semPasta = nomeOriginal.split(/[\\/]/).pop() ?? "";
  let nome = semPasta
    .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/, "")
    .trim();
  if (!nome) nome = "arquivo";
  if (NOMES_RESERVADOS_WINDOWS.test(nome)) nome = `_${nome}`;
  if (nome.length > 200) {
    const ponto = nome.lastIndexOf(".");
    const extensao = ponto > 0 && nome.length - ponto <= 20 ? nome.slice(ponto) : "";
    nome = nome.slice(0, 200 - extensao.length) + extensao;
  }
  return nome;
}

/* "relatorio.pdf", 2 -> "relatorio (2).pdf" */
export function nomeComSufixo(nome: string, numero: number): string {
  if (numero <= 1) return nome;
  const ponto = nome.lastIndexOf(".");
  if (ponto <= 0) return `${nome} (${numero})`;
  return `${nome.slice(0, ponto)} (${numero})${nome.slice(ponto)}`;
}

/* Pasta de cada envio: "2026-12-03 14-35-12" (hora de Brasília), ordenável e válida no Windows. */
export function nomePastaDoEnvio(data: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(data);
  const valor = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((parte) => parte.type === tipo)?.value ?? "00";
  return `${valor("year")}-${valor("month")}-${valor("day")} ${valor("hour")}-${valor("minute")}-${valor("second")}`;
}
