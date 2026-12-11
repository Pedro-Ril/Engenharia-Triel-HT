import "server-only";

import {
  decodificarBilhetes,
  decodificarListaAcesso,
  decodificarListaBiometria,
  embaralharCredencial,
  HORARIO_LIBERADO,
  normalizarCartao,
  registroParaEnvio,
  type Bilhete,
  type RegistroListaAcesso,
} from "./topdata-protocolo";

/*
 * Cliente da API web da catraca Topdata (a mesma que a página de
 * configuração dela usa, em http://<ip>/). Só expõe as operações que a
 * integração precisa e que foram testadas no equipamento.
 *
 * Cuidado ao estender: vários GET dessa API ALTERAM o equipamento
 * (/biometriaexcluitodas apaga todas as digitais, /abreporta libera o
 * giro, /cadastro* entra em modo de cadastro). Nada disso é usado aqui.
 */

const TIMEOUT_MS = 15_000;
const ESPERA_STATUS_MS = 250;
const TENTATIVAS_STATUS = 60;

export class ErroCatraca extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroCatraca";
  }
}

export interface InfoCatraca {
  nomeProduto: string;
  numeroSerial: string;
  versaoFirmware: string;
  moduloBiometrico: boolean;
  digitosCartao: number;
}

/* Esperas antes de repetir um GET cuja conexão caiu (ver requisicao). */
const ESPERAS_RECONEXAO_MS = [500, 1_500, 3_000];

function esperar(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* Motivo curto da falha de rede ("tempo esgotado", "ECONNRESET"...), para o aviso dizer o que houve. */
function causaFalha(error: unknown): string {
  if (!(error instanceof Error)) return "erro desconhecido";
  if (error.name === "TimeoutError") return "tempo esgotado";
  const causa = error.cause as { code?: string; message?: string } | undefined;
  return causa?.code ?? causa?.message ?? error.message;
}

export class ClienteCatracaTopdata {
  private token: string | null = null;
  private readonly base: string;

  constructor(
    host: string,
    private readonly usuario: string,
    private readonly senha: string
  ) {
    const hostLimpo = host.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (!hostLimpo || /[\s/?#@]/.test(hostLimpo)) {
      throw new ErroCatraca("Host da catraca inválido.");
    }
    this.base = `http://${hostLimpo}`;
  }

  private async login(): Promise<void> {
    let resposta: Response;
    try {
      resposta = await fetch(`${this.base}/logme`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usuario: embaralharCredencial(this.usuario),
          senha: embaralharCredencial(this.senha),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (error) {
      throw new ErroCatraca(`A catraca (${this.base}) não respondeu (${causaFalha(error)}).`);
    }

    if (resposta.status === 401) {
      throw new ErroCatraca("Usuário ou senha da catraca inválidos.");
    }
    if (!resposta.ok) {
      throw new ErroCatraca(`A catraca recusou o login (HTTP ${resposta.status}).`);
    }

    const corpo = (await resposta.json()) as { usuario?: string; senha?: string };
    if (!corpo.usuario || !corpo.senha) {
      throw new ErroCatraca("Resposta de login inesperada da catraca.");
    }
    /* A página usa base64("usuario:senha" já embaralhados) como token Bearer. */
    this.token = Buffer.from(`${corpo.usuario}:${corpo.senha}`).toString("base64");
  }

  private async requisicao(
    caminho: string,
    opcoes: { metodo?: string; corpo?: BodyInit; tipo?: string } = {},
    tentarLogin = true
  ): Promise<Response> {
    if (!this.token) await this.login();

    const headers: Record<string, string> = { Authorization: `Bearer ${this.token}` };
    if (opcoes.tipo) headers["Content-Type"] = opcoes.tipo;
    const metodo = opcoes.metodo ?? "GET";

    let resposta: Response | null = null;
    for (let tentativa = 0; !resposta; tentativa++) {
      try {
        resposta = await fetch(`${this.base}${caminho}`, {
          method: metodo,
          headers,
          body: opcoes.corpo,
          signal: AbortSignal.timeout(TIMEOUT_MS),
          cache: "no-store",
        });
      } catch (error) {
        /*
         * Logo depois de gravar uma digital a catraca às vezes derruba a
         * conexão seguinte na hora (visto no /biometriale; um instante depois
         * a mesma leitura funciona). GET aqui é leitura ou só dispara uma
         * leitura, então repete; tempo esgotado não repete (catraca fora do ar).
         */
        const esgotouTempo = error instanceof Error && error.name === "TimeoutError";
        if (metodo === "GET" && !esgotouTempo && tentativa < ESPERAS_RECONEXAO_MS.length) {
          await esperar(ESPERAS_RECONEXAO_MS[tentativa]);
          continue;
        }
        throw new ErroCatraca(`A catraca não respondeu em ${caminho} (${causaFalha(error)})`);
      }
    }

    if (resposta.status === 401 && tentarLogin) {
      this.token = null;
      return this.requisicao(caminho, opcoes, false);
    }

    return resposta;
  }

  private async json<T>(caminho: string): Promise<T> {
    const resposta = await this.requisicao(caminho);
    if (!resposta.ok) throw new ErroCatraca(`Erro HTTP ${resposta.status} em ${caminho}.`);
    return (await resposta.json()) as T;
  }

  private async binario(caminho: string): Promise<Uint8Array> {
    const resposta = await this.requisicao(caminho);
    if (!resposta.ok) throw new ErroCatraca(`Erro HTTP ${resposta.status} em ${caminho}.`);
    return new Uint8Array(await resposta.arrayBuffer());
  }

  /* Repete o GET enquanto a catraca responder status 0 ("processando"). */
  private async aguardarStatus<T extends { status?: number }>(caminho: string): Promise<T> {
    for (let tentativa = 0; tentativa < TENTATIVAS_STATUS; tentativa++) {
      await esperar(ESPERA_STATUS_MS);
      const resposta = await this.requisicao(caminho);
      if (resposta.status === 503) continue;
      if (!resposta.ok) throw new ErroCatraca(`Erro HTTP ${resposta.status} em ${caminho}.`);

      const corpo = (await resposta.json()) as T;
      if (corpo.status !== 0) return corpo;
    }
    throw new ErroCatraca(`A catraca não concluiu a operação (${caminho}).`);
  }

  /* ==================== Informações ==================== */

  async info(): Promise<InfoCatraca> {
    const info = await this.json<{
      nomeProduto?: string;
      numeroSerial?: string;
      versaoFw?: string;
      versaoVariacaoFw?: string;
      moduloBio?: boolean;
    }>("/info");
    const acesso = await this.json<{ numeroDigitosCartao?: number }>("/configuracaoacesso");

    return {
      nomeProduto: info.nomeProduto ?? "",
      numeroSerial: info.numeroSerial ?? "",
      versaoFirmware: [info.versaoFw, info.versaoVariacaoFw].filter(Boolean).join("."),
      moduloBiometrico: Boolean(info.moduloBio),
      digitosCartao: acesso.numeroDigitosCartao ?? 0,
    };
  }

  /* ==================== Lista de acesso ==================== */

  async listarAcesso(): Promise<RegistroListaAcesso[]> {
    const todos: RegistroListaAcesso[] = [];
    let posicao = 0;

    for (let pagina = 0; pagina < 1000; pagina++) {
      const registros = decodificarListaAcesso(await this.binario(`/listaacesso?posicao=${posicao}`));
      if (registros.length === 0) break;
      todos.push(...registros);
      posicao = registros[registros.length - 1].posicao + 1;
    }

    return todos;
  }

  async incluirAcesso(cartao: string): Promise<void> {
    const resposta = await this.requisicao("/listaacessoincluiregistro", {
      metodo: "POST",
      tipo: "application/json",
      corpo: JSON.stringify({ identificador: normalizarCartao(cartao), horario: HORARIO_LIBERADO }),
    });
    if (!resposta.ok) {
      throw new ErroCatraca(`A catraca recusou incluir o cartão ${cartao} (HTTP ${resposta.status}).`);
    }
  }

  async excluirAcesso(cartao: string): Promise<void> {
    const resposta = await this.requisicao(
      `/listaacessoexcluiregistro?identificador=${normalizarCartao(cartao)}`,
      { metodo: "DELETE" }
    );
    if (!resposta.ok) {
      throw new ErroCatraca(`A catraca recusou remover o cartão ${cartao} (HTTP ${resposta.status}).`);
    }
  }

  /* ==================== Biometria ==================== */

  /*
   * Cartões que têm digital na catraca. A lista sai em pacotes de 256:
   * pede o pacote (/listabiometriareq), espera ficar pronto e lê as
   * páginas; o cabeçalho diz se há mais pacotes.
   */
  async listarCartoesComBiometria(): Promise<Set<string>> {
    const cartoes = new Set<string>();

    await this.binario("/listabiometriareqquantidade"); /* só dispara; responde sem corpo */
    await this.aguardarStatus("/listabiometriaquantidade");

    for (let pacote = 0; pacote < 100; pacote++) {
      const inicioPacote = 256 * pacote;
      await this.binario(`/listabiometriareq?posicao=${inicioPacote}`);
      await this.aguardarStatus("/listabiometriastatus");

      let posicao = inicioPacote;
      let ultimoCabecalho = { pacoteAtual: 0, totalPacotes: 0 };

      for (let pagina = 0; pagina < 100; pagina++) {
        const lista = decodificarListaBiometria(await this.binario(`/listabiometria?posicao=${posicao}`));
        if (lista.registros.length === 0) break;
        ultimoCabecalho = lista;
        lista.registros.forEach((registro) => cartoes.add(registro.cartao));
        posicao += lista.registros.length;
      }

      if (ultimoCabecalho.pacoteAtual === ultimoCabecalho.totalPacotes) break;
    }

    return cartoes;
  }

  async excluirBiometria(cartao: string): Promise<void> {
    const resposta = await this.requisicao(`/biometriaexclui?identificador=${normalizarCartao(cartao)}`, {
      metodo: "DELETE",
    });
    if (!resposta.ok) {
      throw new ErroCatraca(`A catraca recusou apagar a digital do cartão ${cartao} (HTTP ${resposta.status}).`);
    }
  }

  /*
   * Grava o registro biométrico (ver montarRegistroBiometria). A catraca
   * costuma responder 503 na primeira tentativa enquanto acorda o
   * módulo biométrico; a página dela também repete.
   */
  async enviarBiometria(registro: Uint8Array): Promise<void> {
    const corpo = registroParaEnvio(registro);
    let aceito = false;

    for (let tentativa = 0; tentativa < 6 && !aceito; tentativa++) {
      const resposta = await this.requisicao("/biometriainclui", {
        metodo: "POST",
        tipo: "application/octet-stream",
        corpo: new Uint8Array(corpo),
      });
      if (resposta.status === 503) {
        await esperar(300);
        continue;
      }
      if (!resposta.ok) throw new ErroCatraca(`A catraca recusou a digital (HTTP ${resposta.status}).`);
      aceito = true;
    }

    if (!aceito) throw new ErroCatraca("O módulo biométrico da catraca não respondeu.");

    const status = await this.aguardarStatus<{ status?: number }>("/biometriastatusinclusao");
    if (status.status !== 1) {
      throw new ErroCatraca(`A catraca não gravou a digital (status ${status.status}).`);
    }
  }

  /* Lê de volta o registro biométrico de um cartão (null se não houver). */
  async lerBiometria(cartao: string): Promise<Buffer | null> {
    await this.binario(`/biometriale?identificador=${normalizarCartao(cartao)}`);
    const status = await this.aguardarStatus<{ status?: number; templates?: string }>("/biometriastatusleitura");
    return status.templates ? Buffer.from(status.templates, "base64") : null;
  }

  /* ==================== Registros de passagem ==================== */

  /* Lê da posição 0 em diante, a próxima página a partir do último id + 1 (como a página da catraca). */
  async listarBilhetes(): Promise<Bilhete[]> {
    const todos: Bilhete[] = [];
    let posicao = 0;

    for (let pagina = 0; pagina < 5000; pagina++) {
      const bilhetes = decodificarBilhetes(await this.binario(`/listabilhetes?posicao=${posicao}`));
      if (bilhetes.length === 0) break;
      todos.push(...bilhetes);
      posicao = bilhetes[bilhetes.length - 1].id + 1;
    }

    return todos;
  }
}
