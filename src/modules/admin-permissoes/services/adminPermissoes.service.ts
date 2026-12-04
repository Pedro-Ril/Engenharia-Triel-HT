import type { Visualizacao3D } from "@/lib/terminal-fabrica/visualizacao-3d";
import type { FuncionarioRh } from "@/modules/aprovacoes/types/aprovacoes.types";
import type { DownloadAdmin } from "@/modules/downloads/types/downloads.types";
import type {
  AssetTemplate,
  CampoDinamico,
  Template,
  TemplateJson,
  TemplateVersao,
  VinculoTemplate,
} from "@/modules/desenho-aprovacao/types/template.types";
import type { TipoProdutoOfAdmin } from "@/modules/consulta-ordem-fabricacao/types/ordemFabricacao.types";
import type { WikiArtigo, WikiTopico } from "@/modules/wiki/types/wiki.types";

import type {
  AlcadaConfig,
  DadosAlcadaEnvio,
  HistoricoAlcada,
  RubricaAprovador,
  ConfigAprovacoes,
  ConfigPedidosCompra,
  ResultadoTesteErpPedido,
  Atualizacao,
  AtualizacaoTag,
  BuscaTerminalFabrica,
  ChamadosConfig,
  ConfigErpEstoqueUsados,
  ResultadoSincronizacaoExtrato,
  ConfigEstruturaSubstituicao,
  ConfigIntegraLantek,
  ConfigConferenciaDerivados,
  ConfigEngenhariaVersatil,
  ConfigIntegraTubest,
  ConfigMateriaPrima,
  ConfiguracaoAd,
  ConfiguracaoDb,
  ConfiguracaoFirebird,
  ConfiguracaoSmtp,
  CriptografiaSmtp,
  Empresa,
  EmpresaComCatalogo,
  FiltrosBuscasTerminalFabrica,
  ImpressaoTerminal,
  OpcoesFiltroBuscas,
  RelatorioBuscasTerminalFabrica,
  ItensMateriaPrimaCachePaginados,
  LogSincronizacaoMateriaPrima,
  PermissaoImpressaoTerminal,
  PortalModulo,
  PortalPermissao,
  PortalSetor,
  PortalUsuarioAdmin,
  RegraEscopo,
  ResultadoTesteConexaoAd,
  ResultadoTesteConexaoDb,
  ResultadoTesteConexaoFirebird,
  ResumoBuscasTerminalFabrica,
  ResumoImpressoesTerminal,
  TipoRegraEscopo,
  StatusManutencao,
  TemaPadrao,
  TipoAtualizacaoItem,
  TransferenciaAdmin,
  TransferenciaConfig,
  UnidadeEmpresa,
  VinculosHome,
  VinculoUnidade,
} from "../types/adminPermissoes.types";

interface ApiEnvelope<T> {
  ok: boolean;
  message?: string;
  data?: T;
}

async function parseResponse<T>(response: Response): Promise<ApiEnvelope<T>> {
  return response.json();
}

export async function listarSetores(): Promise<PortalSetor[]> {
  const response = await fetch("/api/admin/setores");
  const body = await parseResponse<PortalSetor[]>(response);
  return body.data ?? [];
}

export async function criarSetor(dados: {
  chave: string;
  nome: string;
  icone: string | null;
  ordem: number;
}): Promise<ApiEnvelope<PortalSetor>> {
  const response = await fetch("/api/admin/setores", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<PortalSetor>(response);
}

export async function atualizarSetor(
  id: string,
  dados: { nome: string; icone: string | null; ordem: number; ativo: boolean }
): Promise<ApiEnvelope<PortalSetor>> {
  const response = await fetch(`/api/admin/setores/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<PortalSetor>(response);
}

export async function excluirSetor(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/setores/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function listarModulos(): Promise<PortalModulo[]> {
  const response = await fetch("/api/admin/modulos");
  const body = await parseResponse<PortalModulo[]>(response);
  return body.data ?? [];
}

export async function criarModulo(dados: {
  setorIds: string[];
  chave: string;
  nome: string;
  path: string;
  icone: string | null;
  publicoSemLogin: boolean;
  publicoAutenticado: boolean;
  emDesenvolvimento: boolean;
  restritoAtendenteChamados?: boolean;
  ordem: number;
}): Promise<ApiEnvelope<PortalModulo>> {
  const response = await fetch("/api/admin/modulos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<PortalModulo>(response);
}

export async function atualizarModulo(
  id: string,
  dados: {
    nome: string;
    path: string;
    icone: string | null;
    publicoSemLogin: boolean;
    publicoAutenticado: boolean;
    emDesenvolvimento: boolean;
    restritoAtendenteChamados: boolean;
    ativo: boolean;
    ordem: number;
    setorIds: string[];
  }
): Promise<ApiEnvelope<PortalModulo>> {
  const response = await fetch(`/api/admin/modulos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<PortalModulo>(response);
}

export async function excluirModulo(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/modulos/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function listarUsuarios(): Promise<PortalUsuarioAdmin[]> {
  const response = await fetch("/api/admin/usuarios");
  const body = await parseResponse<PortalUsuarioAdmin[]>(response);
  return body.data ?? [];
}

export async function atualizarUsuario(
  id: string,
  dados: {
    codigoEmpresa: string | null;
    ativo: boolean;
    email?: string | null;
    departamento?: string | null;
  }
): Promise<ApiEnvelope<PortalUsuarioAdmin>> {
  const response = await fetch(`/api/admin/usuarios/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<PortalUsuarioAdmin>(response);
}

export async function excluirUsuario(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/usuarios/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function forcarLogoutUsuario(
  id: string
): Promise<ApiEnvelope<PortalUsuarioAdmin>> {
  const response = await fetch(`/api/admin/usuarios/${id}/forcar-logout`, {
    method: "POST",
  });
  return parseResponse<PortalUsuarioAdmin>(response);
}

export async function forcarLogoutTodos(): Promise<ApiEnvelope<{ totalAfetados: number }>> {
  const response = await fetch("/api/admin/usuarios/forcar-logout-todos", {
    method: "POST",
  });
  return parseResponse<{ totalAfetados: number }>(response);
}

export async function buscarStatusManutencao(): Promise<StatusManutencao | null> {
  const response = await fetch("/api/admin/manutencao");
  const body = await parseResponse<StatusManutencao>(response);
  return body.data ?? null;
}

export async function salvarStatusManutencao(dados: {
  ativo: boolean;
  mensagem?: string | null;
}): Promise<ApiEnvelope<StatusManutencao>> {
  const response = await fetch("/api/admin/manutencao", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<StatusManutencao>(response);
}

export async function listarEmpresas(): Promise<Empresa[]> {
  const response = await fetch("/api/admin/empresas");
  const body = await parseResponse<Empresa[]>(response);
  return body.data ?? [];
}

export async function criarEmpresa(dados: {
  nome: string;
  codigo?: string | null;
  cnpj?: string | null;
  corPrimariaClara: string;
  corPrimariaEscura: string;
}): Promise<ApiEnvelope<Empresa>> {
  const response = await fetch("/api/admin/empresas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<Empresa>(response);
}

export async function listarUnidades(): Promise<UnidadeEmpresa[]> {
  const response = await fetch("/api/admin/empresas/unidades");
  const body = await parseResponse<UnidadeEmpresa[]>(response);
  return body.data ?? [];
}

export async function criarUnidade(dados: {
  empresaId: string;
  nome: string;
}): Promise<ApiEnvelope<UnidadeEmpresa>> {
  const response = await fetch("/api/admin/empresas/unidades", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<UnidadeEmpresa>(response);
}

export async function atualizarUnidade(
  id: string,
  dados: { nome?: string; ativa?: boolean }
): Promise<ApiEnvelope<UnidadeEmpresa>> {
  const response = await fetch(`/api/admin/empresas/unidades/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<UnidadeEmpresa>(response);
}

export async function listarVinculosUnidades(): Promise<VinculoUnidade[]> {
  const response = await fetch("/api/admin/usuarios/unidades");
  const body = await parseResponse<VinculoUnidade[]>(response);
  return body.data ?? [];
}

export async function definirUnidadesDoUsuario(
  usuarioId: string,
  unidadeIds: string[]
): Promise<ApiEnvelope<string[]>> {
  const response = await fetch(`/api/admin/usuarios/${usuarioId}/unidades`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ unidadeIds }),
  });
  return parseResponse<string[]>(response);
}

export async function atualizarEmpresa(
  id: string,
  dados: {
    nome?: string;
    codigo?: string | null;
    cnpj?: string | null;
    corPrimariaClara?: string;
    corPrimariaEscura?: string;
    ativa?: boolean;
  }
): Promise<ApiEnvelope<Empresa>> {
  const response = await fetch(`/api/admin/empresas/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<Empresa>(response);
}

export async function buscarTemaPadrao(): Promise<TemaPadrao | null> {
  const response = await fetch("/api/admin/tema-padrao");
  const body = await parseResponse<TemaPadrao | null>(response);
  return body.data ?? null;
}

export async function salvarTemaPadrao(dados: {
  corPrimariaClara: string;
  corPrimariaEscura: string;
}): Promise<ApiEnvelope<TemaPadrao>> {
  const response = await fetch("/api/admin/tema-padrao", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<TemaPadrao>(response);
}

export async function restaurarTemaPadrao(): Promise<ApiEnvelope<null>> {
  const response = await fetch("/api/admin/tema-padrao", { method: "DELETE" });
  return parseResponse<null>(response);
}

export interface ResultadoImportacaoAd {
  encontrados: number;
  criados: number;
  atualizados: number;
  ignorados: number;
  usuarios: PortalUsuarioAdmin[];
}

export async function importarUsuariosAd(): Promise<
  ApiEnvelope<ResultadoImportacaoAd>
> {
  const response = await fetch("/api/admin/usuarios/importar-ad", {
    method: "POST",
  });
  return parseResponse<ResultadoImportacaoAd>(response);
}

export interface ResultadoAtualizacaoAd {
  verificados: number;
  atualizados: number;
  naoEncontrados: number;
  usuarios: PortalUsuarioAdmin[];
}

export async function atualizarUsuariosDoAd(): Promise<
  ApiEnvelope<ResultadoAtualizacaoAd>
> {
  const response = await fetch("/api/admin/usuarios/atualizar-ad", {
    method: "POST",
  });
  return parseResponse<ResultadoAtualizacaoAd>(response);
}

export async function listarPermissoes(): Promise<PortalPermissao[]> {
  const response = await fetch("/api/admin/permissoes");
  const body = await parseResponse<PortalPermissao[]>(response);
  return body.data ?? [];
}

export async function concederPermissao(dados: {
  usuarioId: string;
  moduloId: string;
}): Promise<ApiEnvelope<PortalPermissao>> {
  const response = await fetch("/api/admin/permissoes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<PortalPermissao>(response);
}

export async function revogarPermissao(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/permissoes/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function buscarConfiguracaoAd(): Promise<ConfiguracaoAd | null> {
  const response = await fetch("/api/admin/configuracao-ad");
  const body = await parseResponse<ConfiguracaoAd | null>(response);
  return body.data ?? null;
}

export async function salvarConfiguracaoAd(dados: {
  url: string;
  baseDn: string;
  usuarioServico: string;
  senhaServico: string | null;
  grupoAdminDn: string;
  grupoUsuariosDn: string | null;
}): Promise<ApiEnvelope<ConfiguracaoAd>> {
  const response = await fetch("/api/admin/configuracao-ad", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfiguracaoAd>(response);
}

export async function testarConexaoAd(dados: {
  url: string;
  usuarioServico: string;
  senhaServico: string | null;
  grupoAdminDn: string;
  grupoUsuariosDn: string | null;
}): Promise<ApiEnvelope<ResultadoTesteConexaoAd>> {
  const response = await fetch("/api/admin/configuracao-ad/testar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ResultadoTesteConexaoAd>(response);
}

/* =========================================================
   Configuração — Banco de dados (.env)
   ========================================================= */

export async function buscarConfiguracaoDb(): Promise<ConfiguracaoDb | null> {
  const response = await fetch("/api/admin/configuracao-db");
  const body = await parseResponse<ConfiguracaoDb | null>(response);
  return body.data ?? null;
}

export interface DadosConfiguracaoDb {
  server: string;
  database: string;
  user: string;
  senha: string | null;
  encrypt: boolean;
  trustServerCertificate: boolean;
}

export async function testarConexaoDb(
  dados: DadosConfiguracaoDb
): Promise<ApiEnvelope<ResultadoTesteConexaoDb>> {
  const response = await fetch("/api/admin/configuracao-db/testar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ResultadoTesteConexaoDb>(response);
}

export async function salvarConfiguracaoDb(
  dados: DadosConfiguracaoDb
): Promise<ApiEnvelope<ConfiguracaoDb>> {
  const response = await fetch("/api/admin/configuracao-db", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfiguracaoDb>(response);
}

export async function reiniciarAplicacao(): Promise<ApiEnvelope<null>> {
  const response = await fetch("/api/admin/configuracao-db/reiniciar", {
    method: "POST",
  });
  return parseResponse<null>(response);
}

/* =========================================================
   Configuração — Firebird / ERP-RH (.env)
   ========================================================= */

export async function buscarConfiguracaoFirebird(): Promise<ConfiguracaoFirebird | null> {
  const response = await fetch("/api/admin/configuracao-firebird");
  const body = await parseResponse<ConfiguracaoFirebird | null>(response);
  return body.data ?? null;
}

export interface DadosConfiguracaoFirebird {
  host: string;
  port: number;
  database: string;
  user: string;
  senha: string | null;
  charset: string;
  role: string;
  poolMin: number;
  poolMax: number;
}

export async function testarConexaoFirebird(
  dados: DadosConfiguracaoFirebird
): Promise<ApiEnvelope<ResultadoTesteConexaoFirebird>> {
  const response = await fetch("/api/admin/configuracao-firebird/testar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ResultadoTesteConexaoFirebird>(response);
}

export async function salvarConfiguracaoFirebird(
  dados: DadosConfiguracaoFirebird
): Promise<ApiEnvelope<ConfiguracaoFirebird>> {
  const response = await fetch("/api/admin/configuracao-firebird", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfiguracaoFirebird>(response);
}

export interface BuscasTerminalFabricaData {
  buscas: BuscaTerminalFabrica[];
  total: number;
  resumo: ResumoBuscasTerminalFabrica;
}

function queryFiltrosBuscas(filtros: FiltrosBuscasTerminalFabrica): URLSearchParams {
  const query = new URLSearchParams();
  if (filtros.de) query.set("de", filtros.de);
  if (filtros.ate) query.set("ate", filtros.ate);
  for (const origem of filtros.origens) query.append("origem", origem);
  for (const usuario of filtros.usuarios) query.append("usuario", usuario);
  return query;
}

export async function buscarBuscasTerminalFabrica(params: {
  pagina: number;
  porPagina: number;
  filtros: FiltrosBuscasTerminalFabrica;
}): Promise<ApiEnvelope<BuscasTerminalFabricaData>> {
  const query = queryFiltrosBuscas(params.filtros);
  query.set("pagina", String(params.pagina));
  query.set("porPagina", String(params.porPagina));
  const response = await fetch(`/api/admin/terminal-fabrica/buscas?${query.toString()}`);
  return parseResponse<BuscasTerminalFabricaData>(response);
}

export async function buscarOpcoesFiltroBuscasTerminal(): Promise<ApiEnvelope<OpcoesFiltroBuscas>> {
  const response = await fetch("/api/admin/terminal-fabrica/buscas/opcoes");
  return parseResponse<OpcoesFiltroBuscas>(response);
}

export async function buscarRelatorioBuscasTerminal(
  filtros: FiltrosBuscasTerminalFabrica
): Promise<ApiEnvelope<RelatorioBuscasTerminalFabrica>> {
  const response = await fetch(`/api/admin/terminal-fabrica/buscas/relatorio?${queryFiltrosBuscas(filtros).toString()}`);
  return parseResponse<RelatorioBuscasTerminalFabrica>(response);
}

/*
 * Impressão de desenho na Consulta 2D / 3D: quem pode (permissão por
 * usuário) e o que já foi pedido para imprimir.
 */
/* Em qual app o 3D abre em cada aparelho do Terminal de Fábrica (3D Navigate, 3D Play ou Product Explorer). */
export interface AparelhoTerminalFabrica {
  id: string;
  nome: string | null;
  grade: string;
  ultimoHeartbeatEm: string | null;
  visualizacao: Visualizacao3D;
}

export async function listarAparelhosTerminalFabrica(): Promise<ApiEnvelope<AparelhoTerminalFabrica[]>> {
  const response = await fetch("/api/admin/terminal-fabrica/visualizacao", { cache: "no-store" });
  return parseResponse<AparelhoTerminalFabrica[]>(response);
}

export async function salvarVisualizacaoAparelho(
  terminalId: string,
  visualizacao: Visualizacao3D
): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/terminal-fabrica/visualizacao/${terminalId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visualizacao }),
  });
  return parseResponse<null>(response);
}

export async function listarPermissoesImpressaoTerminal(): Promise<
  ApiEnvelope<PermissaoImpressaoTerminal[]>
> {
  const response = await fetch("/api/admin/terminal-fabrica/impressao-permissoes");
  return parseResponse<PermissaoImpressaoTerminal[]>(response);
}

export async function liberarImpressaoTerminal(
  usuarioId: string
): Promise<ApiEnvelope<PermissaoImpressaoTerminal>> {
  const response = await fetch("/api/admin/terminal-fabrica/impressao-permissoes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuarioId }),
  });
  return parseResponse<PermissaoImpressaoTerminal>(response);
}

export async function revogarImpressaoTerminal(usuarioId: string): Promise<ApiEnvelope<null>> {
  const query = new URLSearchParams({ usuarioId });
  const response = await fetch(
    `/api/admin/terminal-fabrica/impressao-permissoes?${query.toString()}`,
    { method: "DELETE" }
  );
  return parseResponse<null>(response);
}

export interface ImpressoesTerminalFabricaData {
  impressoes: ImpressaoTerminal[];
  total: number;
  resumo: ResumoImpressoesTerminal;
}

export async function buscarImpressoesTerminalFabrica(params: {
  pagina: number;
  porPagina: number;
}): Promise<ImpressoesTerminalFabricaData> {
  const query = new URLSearchParams({
    pagina: String(params.pagina),
    porPagina: String(params.porPagina),
  });
  const response = await fetch(`/api/admin/terminal-fabrica/impressoes?${query.toString()}`);
  const body = await parseResponse<ImpressoesTerminalFabricaData>(response);
  return (
    body.data ?? {
      impressoes: [],
      total: 0,
      resumo: { totalImpressoes: 0, impressoesHoje: 0, usuariosLiberados: 0 },
    }
  );
}

export async function listarTagsAtualizacao(): Promise<AtualizacaoTag[]> {
  const response = await fetch("/api/admin/atualizacoes/tags");
  const body = await parseResponse<AtualizacaoTag[]>(response);
  return body.data ?? [];
}

export async function criarTagAtualizacao(dados: {
  chave: string;
  nome: string;
  cor: string;
  ordem: number;
}): Promise<ApiEnvelope<AtualizacaoTag>> {
  const response = await fetch("/api/admin/atualizacoes/tags", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<AtualizacaoTag>(response);
}

export async function atualizarTagAtualizacao(
  id: string,
  dados: { nome: string; cor: string; ordem: number; ativo: boolean }
): Promise<ApiEnvelope<AtualizacaoTag>> {
  const response = await fetch(`/api/admin/atualizacoes/tags/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<AtualizacaoTag>(response);
}

export async function excluirTagAtualizacao(
  id: string
): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/atualizacoes/tags/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function listarAtualizacoesAdmin(): Promise<Atualizacao[]> {
  const response = await fetch("/api/admin/atualizacoes");
  const body = await parseResponse<Atualizacao[]>(response);
  return body.data ?? [];
}

export interface SalvarAtualizacaoDados {
  versao: string;
  titulo: string;
  descricao: string;
  publicadoEm: string;
  publicado: boolean;
  ordem: number;
  tagIds: string[];
  itens: { tipo: TipoAtualizacaoItem; texto: string; tagIds: string[] }[];
}

export async function criarAtualizacao(
  dados: SalvarAtualizacaoDados
): Promise<ApiEnvelope<Atualizacao>> {
  const response = await fetch("/api/admin/atualizacoes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<Atualizacao>(response);
}

export async function atualizarAtualizacao(
  id: string,
  dados: SalvarAtualizacaoDados
): Promise<ApiEnvelope<Atualizacao>> {
  const response = await fetch(`/api/admin/atualizacoes/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<Atualizacao>(response);
}

export async function excluirAtualizacao(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/atualizacoes/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function listarDownloadsAdmin(): Promise<DownloadAdmin[]> {
  const response = await fetch("/api/admin/downloads");
  const body = await parseResponse<DownloadAdmin[]>(response);
  return body.data ?? [];
}

/*
 * FormData (não JSON) porque o arquivo vai junto com os campos
 * de texto — quem monta o FormData (nome, descrição, arquivo,
 * instruções/funcionamento como JSON) é o próprio painel admin.
 */
export async function criarDownloadAdmin(dados: FormData): Promise<ApiEnvelope<DownloadAdmin>> {
  const response = await fetch("/api/admin/downloads", {
    method: "POST",
    body: dados,
  });
  return parseResponse<DownloadAdmin>(response);
}

export async function atualizarDownloadAdmin(
  id: string,
  dados: FormData
): Promise<ApiEnvelope<DownloadAdmin>> {
  const response = await fetch(`/api/admin/downloads/${id}`, {
    method: "PATCH",
    body: dados,
  });
  return parseResponse<DownloadAdmin>(response);
}

export async function excluirDownloadAdmin(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/downloads/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

/* =========================================================
   ADMIN — wiki
   ========================================================= */

export async function listarWikiArtigosAdmin(): Promise<WikiArtigo[]> {
  const response = await fetch("/api/admin/wiki");
  const body = await parseResponse<WikiArtigo[]>(response);
  return body.data ?? [];
}

export interface DadosWikiArtigo {
  titulo: string;
  conteudo: string;
  moduloId: string | null;
  topicoId: string | null;
  privadoAdmin: boolean;
  ativo: boolean;
}

export async function criarWikiArtigo(
  dados: DadosWikiArtigo
): Promise<ApiEnvelope<WikiArtigo>> {
  const response = await fetch("/api/admin/wiki", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<WikiArtigo>(response);
}

export async function atualizarWikiArtigo(
  id: string,
  dados: Partial<DadosWikiArtigo> & { ordem?: number }
): Promise<ApiEnvelope<WikiArtigo>> {
  const response = await fetch(`/api/admin/wiki/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<WikiArtigo>(response);
}

export async function excluirWikiArtigo(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/wiki/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function listarWikiTopicos(): Promise<WikiTopico[]> {
  const response = await fetch("/api/admin/wiki/topicos");
  const body = await parseResponse<WikiTopico[]>(response);
  return body.data ?? [];
}

export async function criarWikiTopico(dados: {
  nome: string;
  icone: string | null;
}): Promise<ApiEnvelope<WikiTopico>> {
  const response = await fetch("/api/admin/wiki/topicos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<WikiTopico>(response);
}

export async function atualizarWikiTopico(
  id: string,
  dados: { nome?: string; icone?: string | null }
): Promise<ApiEnvelope<WikiTopico>> {
  const response = await fetch(`/api/admin/wiki/topicos/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<WikiTopico>(response);
}

export async function excluirWikiTopico(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/wiki/topicos/${id}`, {
    method: "DELETE",
  });
  return parseResponse<null>(response);
}

export async function uploadWikiImagem(
  arquivo: File
): Promise<ApiEnvelope<{ id: string; url: string }>> {
  const formData = new FormData();
  formData.append("imagem", arquivo);

  const response = await fetch("/api/admin/wiki/imagens", {
    method: "POST",
    body: formData,
  });
  return parseResponse<{ id: string; url: string }>(response);
}

export async function buscarConfigMateriaPrima(): Promise<ConfigMateriaPrima | null> {
  const response = await fetch("/api/admin/materias-primas/config");
  const body = await parseResponse<ConfigMateriaPrima>(response);
  return body.data ?? null;
}

export async function salvarConfigMateriaPrima(dados: {
  apiBaseUrl: string;
  intervaloSincronizacaoMinutos: number | null;
}): Promise<ApiEnvelope<ConfigMateriaPrima>> {
  const response = await fetch("/api/admin/materias-primas/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigMateriaPrima>(response);
}

export async function buscarConfigEstruturaSubstituicao(): Promise<ConfigEstruturaSubstituicao | null> {
  const response = await fetch("/api/admin/estrutura-substituicao/config");
  const body = await parseResponse<ConfigEstruturaSubstituicao>(response);
  return body.data ?? null;
}

export async function salvarConfigEstruturaSubstituicao(dados: {
  urlConsultaEstrutura: string | null;
  urlValidarItens: string | null;
  urlAtualizarEstrutura: string | null;
  urlConsultaEstruturaTeste: string | null;
  urlValidarItensTeste: string | null;
  urlAtualizarEstruturaTeste: string | null;
  usarAmbienteTeste: boolean;
}): Promise<ApiEnvelope<ConfigEstruturaSubstituicao>> {
  const response = await fetch("/api/admin/estrutura-substituicao/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigEstruturaSubstituicao>(response);
}

export async function buscarConfigErpEstoqueUsados(): Promise<ConfigErpEstoqueUsados | null> {
  const response = await fetch("/api/admin/estoque-equipamentos-usados/config");
  const body = await parseResponse<ConfigErpEstoqueUsados>(response);
  return body.data ?? null;
}

export async function salvarConfigErpEstoqueUsados(dados: {
  urlValidarItem: string | null;
  urlValidarItemTeste: string | null;
  urlClientes: string | null;
  urlClientesTeste: string | null;
  usarAmbienteTeste: boolean;
  chaveApi: string | null;
  urlNfEntrada: string | null;
  urlNfEntradaTeste: string | null;
  urlNfSaida: string | null;
  urlNfSaidaTeste: string | null;
  intervaloVerificacaoNfMinutos: number | null;
  campoMascaraChave: string;
  urlExtrato: string | null;
  urlExtratoTeste: string | null;
  intervaloExtratoMinutos: number;
  pastaPdfNfSaida: string | null;
  codEmpPdfNfSaida: number | null;
}): Promise<ApiEnvelope<ConfigErpEstoqueUsados>> {
  const response = await fetch("/api/admin/estoque-equipamentos-usados/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigErpEstoqueUsados>(response);
}

/* Sincroniza todos pelo extrato do ERP; simular=true mostra o que mudaria sem gravar. */
export async function sincronizarExtratoEstoqueUsados(
  simular: boolean
): Promise<ApiEnvelope<{ simular: boolean; resultados: ResultadoSincronizacaoExtrato[] }>> {
  try {
    const response = await fetch("/api/admin/estoque-equipamentos-usados/extrato", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ simular }),
    });
    return await parseResponse<{ simular: boolean; resultados: ResultadoSincronizacaoExtrato[] }>(response);
  } catch {
    return { ok: false, message: "Sem conexão com o Portal. Tente de novo." };
  }
}

export async function buscarConfigIntegraLantek(): Promise<ConfigIntegraLantek | null> {
  const response = await fetch("/api/admin/integra-lantek/config");
  const body = await parseResponse<ConfigIntegraLantek>(response);
  return body.data ?? null;
}

export async function salvarConfigIntegraLantek(dados: {
  foccoApiBaseUrl: string | null;
  foccoApiChave: string | null;
  foccoApiToken: string | null;
  pastaDxf: string | null;
  pastaDesenhos: string | null;
  pastaExportacaoAgro: string | null;
  pastaExportacaoVe: string | null;
}): Promise<ApiEnvelope<ConfigIntegraLantek>> {
  const response = await fetch("/api/admin/integra-lantek/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigIntegraLantek>(response);
}

export async function buscarConfigIntegraTubest(): Promise<ConfigIntegraTubest | null> {
  const response = await fetch("/api/admin/integra-tubest/config");
  const body = await parseResponse<ConfigIntegraTubest>(response);
  return body.data ?? null;
}

export async function salvarConfigIntegraTubest(dados: {
  foccoApiBaseUrl: string | null;
  foccoApiChave: string | null;
  foccoApiToken: string | null;
  pastaStep: string | null;
  pastaStepCiber: string | null;
}): Promise<ApiEnvelope<ConfigIntegraTubest>> {
  const response = await fetch("/api/admin/integra-tubest/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigIntegraTubest>(response);
}

export async function buscarConfigEngenhariaVersatil(): Promise<ConfigEngenhariaVersatil | null> {
  const response = await fetch("/api/admin/engenharia-versatil/config");
  const body = await parseResponse<ConfigEngenhariaVersatil>(response);
  return body.data ?? null;
}

export async function salvarConfigEngenhariaVersatil(dados: {
  pastaProjetos: string | null;
  pastaPdf: string | null;
  pastaDxf: string | null;
  abasBlacklist: string[];
  abasComDxf: string[];
  abasFator: string[];
  erpApiUrl: string | null;
  erpCodEmpresa: number | null;
  erpAmbiente: "teste" | "producao";
}): Promise<ApiEnvelope<ConfigEngenhariaVersatil>> {
  const response = await fetch("/api/admin/engenharia-versatil/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigEngenhariaVersatil>(response);
}

export async function buscarConfigConferenciaDerivados(): Promise<ConfigConferenciaDerivados[] | null> {
  const response = await fetch("/api/admin/conferencia-derivados/config");
  const body = await parseResponse<ConfigConferenciaDerivados[]>(response);
  return body.data ?? null;
}

export async function salvarConfigConferenciaDerivados(dados: {
  empresaId: string;
  pastaPdf: string | null;
  pastaDxf: string | null;
  pastaStep: string | null;
}): Promise<ApiEnvelope<ConfigConferenciaDerivados>> {
  const response = await fetch("/api/admin/conferencia-derivados/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigConferenciaDerivados>(response);
}

/* ---- Consulta Ordem de Fabricação: tipos de produto (pasta de cada um) */

export async function listarTiposOrdemFabricacao(): Promise<TipoProdutoOfAdmin[] | null> {
  const response = await fetch("/api/admin/consulta-ordem-fabricacao/tipos", { cache: "no-store" });
  const body = await parseResponse<TipoProdutoOfAdmin[]>(response);
  return body.ok ? (body.data ?? []) : null;
}

export async function criarTipoOrdemFabricacao(dados: {
  nome: string;
  pasta: string;
}): Promise<ApiEnvelope<TipoProdutoOfAdmin>> {
  const response = await fetch("/api/admin/consulta-ordem-fabricacao/tipos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<TipoProdutoOfAdmin>(response);
}

export async function salvarTipoOrdemFabricacao(
  id: string,
  dados: { nome: string; pasta: string; ativo: boolean }
): Promise<ApiEnvelope<TipoProdutoOfAdmin>> {
  const response = await fetch(`/api/admin/consulta-ordem-fabricacao/tipos/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<TipoProdutoOfAdmin>(response);
}

export async function excluirTipoOrdemFabricacao(id: string): Promise<ApiEnvelope<never>> {
  const response = await fetch(`/api/admin/consulta-ordem-fabricacao/tipos/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return parseResponse<never>(response);
}

export async function buscarConfiguracaoSmtp(): Promise<ConfiguracaoSmtp | null> {
  const response = await fetch("/api/admin/configuracao-smtp");
  const body = await parseResponse<ConfiguracaoSmtp | null>(response);
  return body.data ?? null;
}

export interface DadosConfiguracaoSmtp {
  host: string;
  porta: number;
  criptografia: CriptografiaSmtp;
  autenticacaoAtiva: boolean;
  usuario: string | null;
  senha: string | null;
  remetenteNome: string | null;
  remetenteEmail: string;
}

export async function salvarConfiguracaoSmtp(
  dados: DadosConfiguracaoSmtp
): Promise<ApiEnvelope<ConfiguracaoSmtp>> {
  const response = await fetch("/api/admin/configuracao-smtp", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfiguracaoSmtp>(response);
}

export async function testarConfiguracaoSmtp(
  dados: DadosConfiguracaoSmtp
): Promise<ApiEnvelope<null>> {
  const response = await fetch("/api/admin/configuracao-smtp/testar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<null>(response);
}

export async function buscarConfigTransferencia(): Promise<TransferenciaConfig | null> {
  const response = await fetch("/api/admin/transferencia-arquivos/config");
  const body = await parseResponse<TransferenciaConfig>(response);
  return body.data ?? null;
}

export async function salvarConfigTransferencia(dados: {
  pastaArmazenamento: string;
  duracaoMaximaHoras: number | null;
  urlPublica: string | null;
  pastaHomes: string | null;
}): Promise<ApiEnvelope<TransferenciaConfig>> {
  const response = await fetch("/api/admin/transferencia-arquivos/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<TransferenciaConfig>(response);
}

/* data null = pasta das homes ainda não configurada. */
export async function buscarVinculosHome(): Promise<ApiEnvelope<VinculosHome | null>> {
  const response = await fetch("/api/admin/transferencia-arquivos/homes");
  return parseResponse<VinculosHome | null>(response);
}

/* `pasta` null = volta ao automático (pelo nome do AD). */
export async function vincularPastaHome(usuarioId: string, pasta: string | null): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/transferencia-arquivos/homes/${usuarioId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pasta }),
  });
  return parseResponse<null>(response);
}

export async function buscarConfigChamados(): Promise<ChamadosConfig | null> {
  const response = await fetch("/api/admin/chamados/config");
  const body = await parseResponse<ChamadosConfig>(response);
  return body.data ?? null;
}

export async function salvarConfigChamados(dados: {
  urlPublica: string | null;
  diasAutoResolucao: number | null;
}): Promise<ApiEnvelope<ChamadosConfig>> {
  const response = await fetch("/api/admin/chamados/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ChamadosConfig>(response);
}

export async function listarTransferenciasAdmin(): Promise<TransferenciaAdmin[]> {
  const response = await fetch("/api/admin/transferencia-arquivos");
  const body = await parseResponse<TransferenciaAdmin[]>(response);
  return body.data ?? [];
}

export async function excluirTransferenciaAdmin(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/transferencia-arquivos/minhas/${id}`, { method: "DELETE" });
  return parseResponse<null>(response);
}

export async function listarEmpresasComCatalogoMateriaPrima(): Promise<EmpresaComCatalogo[]> {
  const response = await fetch("/api/admin/materias-primas/empresas");
  const body = await parseResponse<EmpresaComCatalogo[]>(response);
  return body.data ?? [];
}

export async function listarLogsSincronizacaoMateriaPrima(): Promise<
  LogSincronizacaoMateriaPrima[]
> {
  const response = await fetch("/api/admin/materias-primas/logs");
  const body = await parseResponse<LogSincronizacaoMateriaPrima[]>(response);
  return body.data ?? [];
}

export async function sincronizarCatalogoMateriaPrimaAdmin(
  codEmpresa: string
): Promise<ApiEnvelope<{ totalItens: number }>> {
  const response = await fetch("/api/admin/materias-primas/sincronizar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codEmpresa }),
  });
  return parseResponse<{ totalItens: number }>(response);
}

export async function listarItensMateriaPrimaCacheAdmin(params: {
  codEmpresa: string;
  pagina: number;
  busca: string;
}): Promise<ApiEnvelope<ItensMateriaPrimaCachePaginados>> {
  const query = new URLSearchParams({
    codEmpresa: params.codEmpresa,
    pagina: String(params.pagina),
    busca: params.busca,
  });
  const response = await fetch(`/api/admin/materias-primas/itens?${query.toString()}`);
  return parseResponse<ItensMateriaPrimaCachePaginados>(response);
}

export async function cancelarSincronizacaoMateriaPrimaAdmin(
  codEmpresa: string
): Promise<ApiEnvelope<null>> {
  const response = await fetch("/api/admin/materias-primas/cancelar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codEmpresa }),
  });
  return parseResponse<null>(response);
}

/* =========================================================
   TEMPLATES DE DESENHO DE APROVAÇÃO
   ========================================================= */

export async function listarTemplatesDesenhoAdmin(): Promise<Template[]> {
  const response = await fetch("/api/admin/desenho-aprovacao/templates");
  const body = await parseResponse<Template[]>(response);
  return body.data ?? [];
}

export async function criarTemplateDesenhoAdmin(dados: {
  nome: string;
  descricao: string | null;
  formatoPapel: string;
  orientacao: "horizontal" | "vertical";
  larguraMm: number;
  alturaMm: number;
}): Promise<ApiEnvelope<Template>> {
  const response = await fetch("/api/admin/desenho-aprovacao/templates", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<Template>(response);
}

export async function atualizarTemplateDesenhoAdmin(
  id: string,
  dados: { nome?: string; descricao?: string | null; status?: "ativo" | "arquivado" }
): Promise<ApiEnvelope<Template>> {
  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<Template>(response);
}

export async function listarCamposDinamicosAdmin(): Promise<CampoDinamico[]> {
  const response = await fetch("/api/admin/desenho-aprovacao/campos");
  const body = await parseResponse<CampoDinamico[]>(response);
  return body.data ?? [];
}

export async function criarCampoDinamicoAdmin(dados: {
  chave: string;
  rotulo: string;
  categoria: string;
  tipoDado: string;
  unidadePadrao: string | null;
  valorExemplo: string | null;
  descricao: string | null;
}): Promise<ApiEnvelope<CampoDinamico>> {
  const response = await fetch("/api/admin/desenho-aprovacao/campos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<CampoDinamico>(response);
}

export async function listarVinculosTemplateAdmin(templateId: string): Promise<VinculoTemplate[]> {
  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${templateId}/vinculos`);
  const body = await parseResponse<VinculoTemplate[]>(response);
  return body.data ?? [];
}

export async function criarVinculoTemplateAdmin(
  templateId: string,
  dados: {
    produto: string;
    modelo: string | null;
    padrao: boolean;
    prioridade: number;
    vigenciaInicio: string | null;
    vigenciaFim: string | null;
  }
): Promise<ApiEnvelope<VinculoTemplate>> {
  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${templateId}/vinculos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<VinculoTemplate>(response);
}

export async function enviarAssetSvgTemplateAdmin(
  templateId: string,
  versaoId: string,
  arquivo: File
): Promise<ApiEnvelope<AssetTemplate>> {
  const formData = new FormData();
  formData.append("versaoId", versaoId);
  formData.append("arquivo", arquivo);

  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${templateId}/assets`, {
    method: "POST",
    body: formData,
  });
  return parseResponse<AssetTemplate>(response);
}

export async function listarVersoesTemplateAdmin(templateId: string): Promise<TemplateVersao[]> {
  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${templateId}/versoes`);
  const body = await parseResponse<TemplateVersao[]>(response);
  return body.data ?? [];
}

export async function criarVersaoTemplateAdmin(
  templateId: string,
  templateJson?: TemplateJson
): Promise<ApiEnvelope<TemplateVersao>> {
  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${templateId}/versoes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(templateJson ? { templateJson } : {}),
  });
  return parseResponse<TemplateVersao>(response);
}

export async function buscarVersaoTemplateAdmin(
  templateId: string,
  versaoId: string
): Promise<ApiEnvelope<TemplateVersao>> {
  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${templateId}/versoes/${versaoId}`);
  return parseResponse<TemplateVersao>(response);
}

export async function salvarRascunhoTemplateAdmin(
  templateId: string,
  versaoId: string,
  templateJson: TemplateJson
): Promise<ApiEnvelope<TemplateVersao>> {
  const response = await fetch(`/api/admin/desenho-aprovacao/templates/${templateId}/versoes/${versaoId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(templateJson),
  });
  return parseResponse<TemplateVersao>(response);
}

export async function publicarVersaoTemplateAdmin(
  templateId: string,
  versaoId: string
): Promise<ApiEnvelope<TemplateVersao>> {
  const response = await fetch(
    `/api/admin/desenho-aprovacao/templates/${templateId}/versoes/${versaoId}/publicar`,
    { method: "POST" }
  );
  return parseResponse<TemplateVersao>(response);
}

export async function arquivarVersaoTemplateAdmin(
  templateId: string,
  versaoId: string
): Promise<ApiEnvelope<TemplateVersao>> {
  const response = await fetch(
    `/api/admin/desenho-aprovacao/templates/${templateId}/versoes/${versaoId}/arquivar`,
    { method: "POST" }
  );
  return parseResponse<TemplateVersao>(response);
}

export async function preVisualizarVersaoTemplateAdmin(
  templateId: string,
  versaoId: string,
  dadosExemplo: Record<string, unknown>
): Promise<ApiEnvelope<{ svg: string }>> {
  const response = await fetch(
    `/api/admin/desenho-aprovacao/templates/${templateId}/versoes/${versaoId}/preview`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dadosExemplo }),
    }
  );
  return parseResponse<{ svg: string }>(response);
}

/* =========================================================
   Aprovações — escopo de colaboradores por usuário
   ========================================================= */

export async function listarFuncionariosRhAdmin(usuarioId: string): Promise<ApiEnvelope<FuncionarioRh[]>> {
  const response = await fetch(`/api/admin/aprovacoes/rh/funcionarios?usuarioId=${usuarioId}`);
  return parseResponse<FuncionarioRh[]>(response);
}

export async function listarRegrasEscopoUsuario(usuarioId: string): Promise<ApiEnvelope<RegraEscopo[]>> {
  const response = await fetch(`/api/admin/aprovacoes/escopo?usuarioId=${usuarioId}`);
  return parseResponse<RegraEscopo[]>(response);
}

export async function adicionarRegraEscopoUsuario(dados: {
  usuarioId: string;
  tipo: TipoRegraEscopo;
  valor: string;
  valorRotulo: string | null;
}): Promise<ApiEnvelope<RegraEscopo>> {
  const response = await fetch("/api/admin/aprovacoes/escopo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<RegraEscopo>(response);
}

export async function removerRegraEscopoUsuario(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/aprovacoes/escopo/${id}`, { method: "DELETE" });
  return parseResponse<null>(response);
}

/* Contagem de todos os usuários de uma vez -- pra mostrar o badge de cada linha na lista de seleção, independente de qual está selecionado. */
export async function contarRegrasEscopoPorUsuario(): Promise<ApiEnvelope<Record<string, number>>> {
  const response = await fetch("/api/admin/aprovacoes/escopo/contagem");
  return parseResponse<Record<string, number>>(response);
}

/* =========================================================
   Aprovações — alçadas (níveis e aprovadores por tipo)
   ========================================================= */

export async function listarAlcadas(): Promise<
  ApiEnvelope<{ alcadas: AlcadaConfig[]; historico: HistoricoAlcada[]; setores: string[] }>
> {
  const response = await fetch("/api/admin/aprovacoes/alcadas", { cache: "no-store" });
  return parseResponse(response);
}

export async function salvarAlcada(dados: DadosAlcadaEnvio, id?: string): Promise<ApiEnvelope<AlcadaConfig>> {
  const response = await fetch(id ? `/api/admin/aprovacoes/alcadas/${id}` : "/api/admin/aprovacoes/alcadas", {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<AlcadaConfig>(response);
}

export async function excluirAlcada(id: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/aprovacoes/alcadas/${id}`, { method: "DELETE" });
  return parseResponse<null>(response);
}

/* Rubricas dos aprovadores (PNG estampado no PDF do pedido de compra). */
export async function listarRubricas(): Promise<ApiEnvelope<RubricaAprovador[]>> {
  const response = await fetch("/api/admin/aprovacoes/rubricas", { cache: "no-store" });
  return parseResponse<RubricaAprovador[]>(response);
}

export async function enviarRubrica(usuarioId: string, arquivo: File): Promise<ApiEnvelope<null>> {
  const formulario = new FormData();
  formulario.append("arquivo", arquivo);
  const response = await fetch(`/api/admin/aprovacoes/rubricas/${usuarioId}`, { method: "PUT", body: formulario });
  return parseResponse<null>(response);
}

export async function removerRubrica(usuarioId: string): Promise<ApiEnvelope<null>> {
  const response = await fetch(`/api/admin/aprovacoes/rubricas/${usuarioId}`, { method: "DELETE" });
  return parseResponse<null>(response);
}

/* Endereço da prévia (só administrador). `versao` evita a imagem antiga em cache depois de trocar. */
export function urlPreviaRubrica(usuarioId: string, versao: string | null): string {
  return `/api/admin/aprovacoes/rubricas/${usuarioId}?v=${encodeURIComponent(versao ?? "")}`;
}

/* =========================================================
   Aprovações — pedidos de compra (integração com o ERP e o SupriConnect)
   ========================================================= */

export async function buscarConfigPedidosCompra(): Promise<ApiEnvelope<ConfigPedidosCompra>> {
  const response = await fetch("/api/admin/aprovacoes/pedidos-compra/config");
  return parseResponse<ConfigPedidosCompra>(response);
}

export async function salvarConfigPedidosCompra(dados: {
  urlPedido: string | null;
  urlPedidoTeste: string | null;
  usarAmbienteTeste: boolean;
  chaveApiErp: string | null;
}): Promise<ApiEnvelope<ConfigPedidosCompra>> {
  const response = await fetch("/api/admin/aprovacoes/pedidos-compra/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigPedidosCompra>(response);
}

export async function gerarChavePedidosCompra(): Promise<
  ApiEnvelope<{ chave: string; config: ConfigPedidosCompra }>
> {
  const response = await fetch("/api/admin/aprovacoes/pedidos-compra/chave", { method: "POST" });
  return parseResponse<{ chave: string; config: ConfigPedidosCompra }>(response);
}

export async function revogarChavePedidosCompra(): Promise<ApiEnvelope<ConfigPedidosCompra>> {
  const response = await fetch("/api/admin/aprovacoes/pedidos-compra/chave", { method: "DELETE" });
  return parseResponse<ConfigPedidosCompra>(response);
}

export async function testarErpPedidosCompra(dados: {
  empresa: number;
  numero: number;
}): Promise<ApiEnvelope<ResultadoTesteErpPedido>> {
  const response = await fetch("/api/admin/aprovacoes/pedidos-compra/testar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ResultadoTesteErpPedido>(response);
}

export async function buscarConfigAprovacoes(): Promise<ApiEnvelope<ConfigAprovacoes>> {
  const response = await fetch("/api/admin/aprovacoes/config");
  return parseResponse<ConfigAprovacoes>(response);
}

export async function salvarConfigAprovacoes(dados: {
  emailRelatorio: string | null;
  urlPublica: string | null;
  modoPainelPadrao: string;
}): Promise<ApiEnvelope<ConfigAprovacoes>> {
  const response = await fetch("/api/admin/aprovacoes/config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return parseResponse<ConfigAprovacoes>(response);
}
