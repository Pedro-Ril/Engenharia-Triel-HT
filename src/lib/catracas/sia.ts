import "server-only";

import { fbQuery } from "@/lib/database/firebird";
import { registrarChamadaExternaSemFalhar } from "@/lib/monitoramento/chamadas-externas";

import { MAX_DIGITAIS_POR_CARTAO, normalizarCartao, templateDeHexSia } from "./topdata-protocolo";

/*
 * Leitura (só leitura) dos colaboradores que vão para as catracas, no
 * SIA/Syspro (Firebird, mesmo banco do módulo Aprovações):
 *
 *  - ativo:   GER_FUNCIONARIO.FUN_SITU = 'A' e sem demissão já passada
 *             (demitido vira FUN_SITU = 'D' com FUN_DTDEMI preenchida)
 *  - cartão:  RHPO_FUNCXGRUPOCOL.FXG_CARTAO (o FUN_CARTAOP_NUM fica 0
 *             para quase todo mundo), vínculo não excluído e vigente hoje
 *  - digitais: RHPO_FUNCXDIGITAIS -> RHPO_TRANSF_DIGITAIS (sensor "LC")
 *             -> RHPO_DIGITAIS.DIG_DIGITAL (template LC em hexadecimal)
 */

export interface ColaboradorCatraca {
  codEmpresa: string;
  codFuncionario: number;
  nome: string;
  cartao: string;
  /* Até 2 templates LC válidos, na ordem mão/dedo do SIA. */
  digitais: Buffer[];
}

export interface LeituraSia {
  colaboradores: ColaboradorCatraca[];
  avisos: string[];
}

interface CartaoRow {
  FUN_CODEMP: number;
  FUN_COD: number;
  FUN_DESC: string;
  CARTAO: string | null;
  FXG_DATA_INI: Date | null;
}

interface DigitalRow {
  FXD_CODEMP: number;
  FXD_CODFUN: number;
  HEX: string | null;
}

export interface PessoaSia {
  codEmpresa: string;
  codFuncionario: number;
}

/* Filtro opcional por pessoas: (empresa = ? AND código = ?) OR ... */
function filtroPessoas(pessoas: PessoaSia[] | undefined, colunaEmpresa: string, colunaFuncionario: string) {
  if (!pessoas) return { sql: "", parametros: [] as number[] };
  if (pessoas.length === 0) return { sql: "AND 1 = 0", parametros: [] as number[] };
  return {
    sql: `AND (${pessoas.map(() => `(${colunaEmpresa} = ? AND ${colunaFuncionario} = ?)`).join(" OR ")})`,
    parametros: pessoas.flatMap((pessoa) => [Number(pessoa.codEmpresa), pessoa.codFuncionario]),
  };
}

function codigosEmpresaValidos(codigos: string[]): number[] {
  return [...new Set(codigos.map((codigo) => codigo.trim()))]
    .filter((codigo) => /^\d{1,5}$/.test(codigo))
    .map(Number);
}

/* `pessoas`: só essas (sincronização de pessoas escolhidas); sem ele, todo mundo das empresas. */
export async function lerColaboradoresSia(codigosEmpresa: string[], pessoas?: PessoaSia[]): Promise<LeituraSia> {
  const empresas = codigosEmpresaValidos(codigosEmpresa);
  if (empresas.length === 0) return { colaboradores: [], avisos: [] };

  const marcadores = empresas.map(() => "?").join(", ");
  const filtroCartoes = filtroPessoas(pessoas, "F.FUN_CODEMP", "F.FUN_COD");
  const filtroDigitais = filtroPessoas(pessoas, "X.FXD_CODEMP", "X.FXD_CODFUN");
  const inicio = performance.now();
  let mensagemErro: string | null = null;

  try {
    const cartoes = await fbQuery<CartaoRow>(
      `
      SELECT F.FUN_CODEMP, F.FUN_COD, TRIM(F.FUN_DESC) AS FUN_DESC,
             TRIM(X.FXG_CARTAO) AS CARTAO, X.FXG_DATA_INI
      FROM GER_FUNCIONARIO F
      JOIN RHPO_FUNCXGRUPOCOL X
        ON X.FXG_CODEMP = F.FUN_CODEMP AND X.FXG_CODFUN = F.FUN_COD
      WHERE F.FUN_SITU = 'A'
        AND (F.FUN_DTDEMI IS NULL OR F.FUN_DTDEMI >= CURRENT_DATE)
        AND F.FUN_CODEMP IN (${marcadores})
        ${filtroCartoes.sql}
        AND X.FXG_EXCLUIDO = 'N'
        AND COALESCE(TRIM(X.FXG_CARTAO), '') <> ''
        AND (X.FXG_DATA_INI IS NULL OR X.FXG_DATA_INI <= CURRENT_DATE)
        AND (X.FXG_DATA_FIM IS NULL OR X.FXG_DATA_FIM >= CURRENT_DATE)
      ORDER BY F.FUN_CODEMP, F.FUN_COD, X.FXG_DATA_INI DESC
      `,
      [...empresas, ...filtroCartoes.parametros]
    );

    /* DIG_DIGITAL é BLOB de texto; o CAST traz o hex inteiro (996 caracteres) sem precisar ler o BLOB à parte. */
    const digitais = await fbQuery<DigitalRow>(
      `
      SELECT X.FXD_CODEMP, X.FXD_CODFUN,
             CAST(SUBSTRING(D.DIG_DIGITAL FROM 1 FOR 1000) AS VARCHAR(1000)) AS HEX
      FROM RHPO_FUNCXDIGITAIS X
      JOIN RHPO_TRANSF_DIGITAIS T ON T.TD_ID = X.FXD_COD_TRANSF_DIGITAIS
      JOIN RHPO_DIGITAIS D ON D.DIG_ID = T.TD_CODDIGITAL
      WHERE X.FXD_CODEMP IN (${marcadores})
        ${filtroDigitais.sql}
        AND TRIM(T.TD_IDENT_SENSOR) = 'LC'
      ORDER BY X.FXD_CODEMP, X.FXD_CODFUN, T.TD_IDENT_MAO, T.TD_IDENT_DEDO, T.TD_ID
      `,
      [...empresas, ...filtroDigitais.parametros]
    );

    return montarColaboradores(cartoes, digitais);
  } catch (error) {
    mensagemErro = error instanceof Error ? error.message : "Erro desconhecido.";
    throw error;
  } finally {
    await registrarChamadaExternaSemFalhar({
      servico: "erp_rh_firebird",
      origem: "uso_real",
      sucesso: mensagemErro === null,
      duracaoMs: performance.now() - inicio,
      mensagemErro,
    });
  }
}

export interface FuncionarioSia {
  codEmpresa: string;
  codFuncionario: number;
  nome: string;
  ativo: boolean;
  /* Crachá vigente hoje (já normalizado), ou null. */
  cartao: string | null;
  qtdDigitais: number;
}

interface FuncionarioRow {
  FUN_CODEMP: number;
  FUN_COD: number;
  FUN_DESC: string;
  ATIVO: number;
  CARTAO: string | null;
  DIGITAIS: number;
}

/*
 * Busca para escolher pessoas: por parte do nome, código do funcionário
 * ou número do crachá. Ativos primeiro; demitidos também aparecem (para
 * tirar da catraca quem o portal tinha colocado).
 */
export async function buscarFuncionariosSia(codigosEmpresa: string[], termo: string): Promise<FuncionarioSia[]> {
  const empresas = codigosEmpresaValidos(codigosEmpresa);
  const texto = termo.trim();
  if (empresas.length === 0 || texto.length < 2) return [];

  const numero = /^\d{1,16}$/.test(texto) ? texto.replace(/^0+(?=\d)/, "") : null;
  const marcadores = empresas.map(() => "?").join(", ");
  const vinculoVigente = `
    X.FXG_CODEMP = F.FUN_CODEMP AND X.FXG_CODFUN = F.FUN_COD
    AND X.FXG_EXCLUIDO = 'N' AND COALESCE(TRIM(X.FXG_CARTAO), '') <> ''
    AND (X.FXG_DATA_INI IS NULL OR X.FXG_DATA_INI <= CURRENT_DATE)
    AND (X.FXG_DATA_FIM IS NULL OR X.FXG_DATA_FIM >= CURRENT_DATE)`;

  const inicio = performance.now();
  let mensagemErro: string | null = null;

  try {
    const linhas = await fbQuery<FuncionarioRow>(
      `
      SELECT FIRST 30 F.FUN_CODEMP, F.FUN_COD, TRIM(F.FUN_DESC) AS FUN_DESC,
        CASE WHEN F.FUN_SITU = 'A' AND (F.FUN_DTDEMI IS NULL OR F.FUN_DTDEMI >= CURRENT_DATE) THEN 1 ELSE 0 END AS ATIVO,
        (SELECT FIRST 1 TRIM(X.FXG_CARTAO) FROM RHPO_FUNCXGRUPOCOL X WHERE ${vinculoVigente} ORDER BY X.FXG_DATA_INI DESC) AS CARTAO,
        (SELECT COUNT(*) FROM RHPO_FUNCXDIGITAIS D JOIN RHPO_TRANSF_DIGITAIS T ON T.TD_ID = D.FXD_COD_TRANSF_DIGITAIS
          WHERE D.FXD_CODEMP = F.FUN_CODEMP AND D.FXD_CODFUN = F.FUN_COD AND TRIM(T.TD_IDENT_SENSOR) = 'LC') AS DIGITAIS
      FROM GER_FUNCIONARIO F
      WHERE F.FUN_CODEMP IN (${marcadores})
        AND (
          F.FUN_DESC CONTAINING ?
          OR F.FUN_COD = ?
          OR EXISTS (SELECT 1 FROM RHPO_FUNCXGRUPOCOL X WHERE ${vinculoVigente} AND TRIM(X.FXG_CARTAO) = ?)
        )
      ORDER BY 4 DESC, 3
      `,
      [...empresas, texto, numero !== null && numero.length <= 9 ? Number(numero) : -1, numero ?? ""]
    );

    return linhas.map((linha) => {
      let cartao: string | null = null;
      try {
        cartao = linha.CARTAO ? normalizarCartao(linha.CARTAO) : null;
      } catch {
        cartao = null;
      }
      return {
        codEmpresa: String(linha.FUN_CODEMP),
        codFuncionario: linha.FUN_COD,
        nome: linha.FUN_DESC,
        ativo: Number(linha.ATIVO) === 1,
        cartao,
        qtdDigitais: Math.min(Number(linha.DIGITAIS), MAX_DIGITAIS_POR_CARTAO),
      };
    });
  } catch (error) {
    mensagemErro = error instanceof Error ? error.message : "Erro desconhecido.";
    throw error;
  } finally {
    await registrarChamadaExternaSemFalhar({
      servico: "erp_rh_firebird",
      origem: "uso_real",
      sucesso: mensagemErro === null,
      duracaoMs: performance.now() - inicio,
      mensagemErro,
    });
  }
}

function montarColaboradores(cartoes: CartaoRow[], digitais: DigitalRow[]): LeituraSia {
  const avisos: string[] = [];

  /*
   * Parte do SIA tem a MESMA digital gravada nos dois dedos (dedo 1 e 2
   * idênticos byte a byte). A catraca descarta o repetido e guarda só um,
   * e a conferência depois do envio falhava: manda cada template uma vez.
   */
  const digitaisPorPessoa = new Map<string, Buffer[]>();
  const comRepetida = new Set<string>();
  for (const linha of digitais) {
    const chave = `${linha.FXD_CODEMP}-${linha.FXD_CODFUN}`;
    const lista = digitaisPorPessoa.get(chave) ?? [];
    const template = templateDeHexSia(linha.HEX);
    if (template && lista.some((existente) => existente.equals(template))) {
      comRepetida.add(chave);
    } else if (template && lista.length < MAX_DIGITAIS_POR_CARTAO) {
      lista.push(template);
    }
    digitaisPorPessoa.set(chave, lista);
  }

  const porPessoa = new Set<string>();
  const porCartao = new Map<string, ColaboradorCatraca>();

  for (const linha of cartoes) {
    const chave = `${linha.FUN_CODEMP}-${linha.FUN_COD}`;
    /* Mais de um vínculo vigente: fica o mais recente (ORDER BY ... FXG_DATA_INI DESC). */
    if (porPessoa.has(chave)) continue;
    porPessoa.add(chave);

    let cartao: string;
    try {
      cartao = normalizarCartao(linha.CARTAO ?? "");
    } catch {
      avisos.push(`${linha.FUN_DESC} (${chave}): cartão "${linha.CARTAO}" inválido no SIA, não enviado.`);
      continue;
    }

    const existente = porCartao.get(cartao);
    if (existente) {
      avisos.push(
        `Cartão ${cartao} está com ${existente.nome} e ${linha.FUN_DESC} no SIA; enviado só para ${existente.nome}.`
      );
      continue;
    }

    porCartao.set(cartao, {
      codEmpresa: String(linha.FUN_CODEMP),
      codFuncionario: linha.FUN_COD,
      nome: linha.FUN_DESC,
      cartao,
      digitais: digitaisPorPessoa.get(chave) ?? [],
    });
  }

  const repetidas = [...porCartao.values()].filter((colaborador) =>
    comRepetida.has(`${colaborador.codEmpresa}-${colaborador.codFuncionario}`)
  ).length;
  if (repetidas > 0) {
    avisos.push(
      `${repetidas} pessoa(s) têm a mesma digital cadastrada nos dois dedos no SIA; foi enviado um dedo só (recadastrar o 2º dedo no ponto resolve).`
    );
  }

  return { colaboradores: [...porCartao.values()], avisos };
}
