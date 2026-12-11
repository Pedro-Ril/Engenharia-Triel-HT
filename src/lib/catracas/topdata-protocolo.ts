import { createHash } from "node:crypto";

/*
 * Formatos binários da API web das catracas Topdata ("Controle Catraca",
 * firmware 7.x, módulo biométrico LC). Nada disso é documentado pela
 * Topdata: foi tirado do JavaScript da própria página da catraca e
 * confirmado em 11/12/2026 lendo registros cadastrados no equipamento
 * (o montador abaixo reproduz byte a byte o que a catraca gera, com 1
 * e com 2 dedos) e testando no leitor com digitais vindas do SIA.
 *
 * Funções puras, sem rede nem banco -- testadas em topdata-protocolo.test.ts.
 */

/* ==================== Credenciais ==================== */

/*
 * A página da catraca embaralha usuário e senha antes do POST /logme
 * (XOR com uma sequência pseudoaleatória de semente 3535) e manda em
 * hexadecimal maiúsculo. Não é criptografia de verdade, só o formato
 * que o firmware espera.
 */
export function embaralharCredencial(texto: string): string {
  let semente = 3535;
  let saida = "";

  for (const byte of Buffer.from(texto, "latin1")) {
    const valor = byte ^ (Math.floor(semente / 256) & 0xff) ^ (semente % 256);
    saida += valor.toString(16).toUpperCase().padStart(2, "0");
    semente = (19436 * semente) % 43117;
  }

  return saida;
}

/* ==================== Cartão ==================== */

/* Cartão como texto de dígitos, sem zeros à esquerda ("08476999" -> "8476999"; "0" continua "0"). */
export function normalizarCartao(cartao: string): string {
  const digitos = cartao.trim();
  if (!/^\d{1,16}$/.test(digitos)) {
    throw new Error(`Cartão inválido: "${cartao}".`);
  }
  return digitos.replace(/^0+(?=\d)/, "");
}

/* 16 dígitos em BCD (8 bytes), como a catraca guarda o identificador. */
export function cartaoParaBcd(cartao: string): Buffer {
  return Buffer.from(normalizarCartao(cartao).padStart(16, "0"), "hex");
}

export function bcdParaCartao(bcd: Uint8Array): string {
  let texto = "";
  for (const byte of bcd) {
    texto += String(byte >> 4) + String(byte & 0x0f);
  }
  return texto.replace(/^0+(?=\d)/, "");
}

/* ==================== Digitais (template LC) ==================== */

export const TAMANHO_TEMPLATE = 498;
const TAMANHO_BLOCO = 502;
const TAMANHO_CABECALHO = 70;
export const MAX_DIGITAIS_POR_CARTAO = 2;
/* Tamanho fixo que o POST /biometriainclui recebe (o resto vai com zeros). */
export const TAMANHO_ENVIO_BIOMETRIA = 1080;

/*
 * Template LC de 498 bytes: os 2 últimos são a soma (16 bits, little
 * endian) dos 496 anteriores. É o mesmo formato que o SIA guarda em
 * RHPO_DIGITAIS.DIG_DIGITAL (lá em hexadecimal).
 */
export function templateValido(template: Uint8Array): boolean {
  if (template.length !== TAMANHO_TEMPLATE) return false;

  let soma = 0;
  for (let i = 0; i < TAMANHO_TEMPLATE - 2; i++) soma += template[i];

  const verificacao = template[TAMANHO_TEMPLATE - 2] | (template[TAMANHO_TEMPLATE - 1] << 8);
  return (soma & 0xffff) === verificacao;
}

/* DIG_DIGITAL do SIA (texto hex) -> template binário; null se não for um template LC válido. */
export function templateDeHexSia(hex: string | null | undefined): Buffer | null {
  const limpo = (hex ?? "").trim();
  if (!/^[0-9a-fA-F]+$/.test(limpo) || limpo.length !== TAMANHO_TEMPLATE * 2) return null;

  const template = Buffer.from(limpo, "hex");
  return templateValido(template) ? template : null;
}

/*
 * Registro biométrico de um cartão, no formato que a catraca devolve
 * em /biometriastatusleitura e aceita em /biometriainclui:
 *
 *   [0..3]   55 55 AA AA
 *   [5..12]  cartão em BCD (16 dígitos), cada byte + 1
 *   [48+2i]  tamanho do bloco do dedo i (502, big endian)
 *   [70+502i] bloco do dedo i: 10 00 + template (498) + 00 00
 *
 * A catraca devolve o registro sem os 2 zeros finais do último bloco;
 * aqui também, para dar para comparar o lido com o enviado.
 */
export function montarRegistroBiometria(cartao: string, templates: Uint8Array[]): Buffer {
  if (templates.length < 1 || templates.length > MAX_DIGITAIS_POR_CARTAO) {
    throw new Error(`Informe de 1 a ${MAX_DIGITAIS_POR_CARTAO} digitais por cartão.`);
  }

  templates.forEach((template, indice) => {
    if (!templateValido(template)) {
      throw new Error(`A digital ${indice + 1} não é um template LC válido.`);
    }
  });

  const registro = Buffer.alloc(TAMANHO_CABECALHO + TAMANHO_BLOCO * templates.length);
  registro.set([0x55, 0x55, 0xaa, 0xaa], 0);

  const bcd = cartaoParaBcd(cartao);
  for (let i = 0; i < bcd.length; i++) registro[5 + i] = bcd[i] + 1;

  templates.forEach((template, indice) => {
    registro.writeUInt16BE(TAMANHO_BLOCO, 48 + 2 * indice);
    const inicio = TAMANHO_CABECALHO + TAMANHO_BLOCO * indice;
    registro[inicio] = 0x10;
    registro[inicio + 1] = 0x00;
    registro.set(template, inicio + 2);
  });

  return registro.subarray(0, registro.length - 2);
}

export function registroParaEnvio(registro: Uint8Array): Buffer {
  if (registro.length > TAMANHO_ENVIO_BIOMETRIA) {
    throw new Error("Registro biométrico maior que o aceito pela catraca.");
  }
  const envio = Buffer.alloc(TAMANHO_ENVIO_BIOMETRIA);
  envio.set(registro, 0);
  return envio;
}

/* Identifica as digitais do SIA (mudou alguma? reenvia). */
export function hashDigitais(templates: Uint8Array[]): string | null {
  if (templates.length === 0) return null;
  const hash = createHash("sha256");
  for (const template of templates) hash.update(template);
  return hash.digest("hex");
}

/* ==================== Listas lidas da catraca ==================== */

export interface RegistroListaAcesso {
  posicao: number;
  cartao: string;
  horario: number;
}

/* Horário "liberado" (sem faixa de horário) da lista de acesso. */
export const HORARIO_LIBERADO = 101;

/* Formato do número de cartão configurado na catraca (1º byte de algumas listas). */
const FORMATO_CARTAO_LIVRE = 1;

function lerCartao(bytes: Uint8Array, formato: number): string {
  if (formato === FORMATO_CARTAO_LIVRE) return bcdParaCartao(bytes);
  /* Formato "Topdata": número de 5 dígitos nos 2 últimos bytes. */
  return String((bytes[6] << 8) | bytes[7]);
}

/* GET /listaacesso: [formato][posição(2) cartão(8) horário(1)]... */
export function decodificarListaAcesso(dados: Uint8Array): RegistroListaAcesso[] {
  if (dados.length === 0) return [];

  const formato = dados[0];
  const registros: RegistroListaAcesso[] = [];

  for (let n = 1; n + 11 <= dados.length; n += 11) {
    registros.push({
      posicao: (dados[n] << 8) | dados[n + 1],
      cartao: lerCartao(dados.subarray(n + 2, n + 10), formato),
      horario: dados[n + 10],
    });
  }

  return registros;
}

export interface RegistroListaBiometria {
  id: number;
  cartao: string;
}

/* GET /listabiometria: [pacote atual(1) total de pacotes(1)][id(2) cartão BCD(8) registros(1)]... */
export function decodificarListaBiometria(dados: Uint8Array): {
  pacoteAtual: number;
  totalPacotes: number;
  registros: RegistroListaBiometria[];
} {
  const registros: RegistroListaBiometria[] = [];

  for (let n = 2; n + 11 <= dados.length; n += 11) {
    registros.push({
      id: (dados[n] << 8) | dados[n + 1],
      cartao: bcdParaCartao(dados.subarray(n + 2, n + 10)),
    });
  }

  return { pacoteAtual: dados[0] ?? 0, totalPacotes: dados[1] ?? 0, registros };
}

export interface Bilhete {
  id: number;
  tipo: number;
  /* Hora local da catraca, sem fuso: "AAAA-MM-DDTHH:MM:00". */
  dataHora: string;
  cartao: string;
}

const TAMANHO_BILHETE = 18;

/* GET /listabilhetes: [formato do cartão][id(2) tipo dia mês ano hora min (reservado) cartão(8) (2)]... */
export function decodificarBilhetes(dados: Uint8Array): Bilhete[] {
  if (dados.length === 0) return [];

  const formato = dados[0];
  const bilhetes: Bilhete[] = [];

  for (let n = 1; n + TAMANHO_BILHETE <= dados.length; n += TAMANHO_BILHETE) {
    const b = dados.subarray(n, n + TAMANHO_BILHETE);
    if (b[2] === 255) continue;

    const doisDigitos = (valor: number) => String(valor).padStart(2, "0");
    bilhetes.push({
      id: (b[0] << 8) | b[1],
      tipo: b[2],
      dataHora: `${2000 + b[5]}-${doisDigitos(b[4])}-${doisDigitos(b[3])}T${doisDigitos(b[6])}:${doisDigitos(b[7])}:00`,
      cartao: lerCartao(b.subarray(8, 16), formato),
    });
  }

  return bilhetes;
}
