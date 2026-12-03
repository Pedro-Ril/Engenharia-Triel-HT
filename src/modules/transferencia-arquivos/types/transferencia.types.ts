export interface ArquivoTransferencia {
  id: string;
  nomeOriginal: string;
  tipoMime: string;
  tamanhoBytes: number;
}

export interface Transferencia {
  id: string;
  token: string;
  arquivos: ArquivoTransferencia[];
  tamanhoTotalBytes: number;
  mensagem: string | null;
  enviadoPorUsuarioId: string;
  destinatarioEmail: string | null;
  emailEnviado: boolean;
  criadoEm: string;
  expiraEm: string;
}

export interface TransferenciaCriada extends Transferencia {
  linkDownload: string;
  avisoEmail: string | null;
}

/* Espelho de SituacaoHome (src/lib/transferencia/home.ts). */
export type SituacaoHome =
  | { configurado: false }
  | {
      configurado: true;
      salvarNaHome: boolean;
      pasta: { nome: string; caminhoDestino: string; origem: "manual" | "automatico" } | null;
      aviso: string | null;
    };

export interface EnvioHome {
  pasta: string;
  arquivos: { nome: string; tamanhoBytes: number }[];
  tamanhoTotalBytes: number;
}

export type TipoAcessoTransferencia ="pagina" | "download_arquivo" | "download_zip";

export interface AcessoTransferencia {
  id: string;
  tipo: TipoAcessoTransferencia;
  arquivoNomeOriginal: string | null;
  usuarioNomeSnapshot: string | null;
  ip: string | null;
  criadoEm: string;
}

export interface ResumoAcessosTransferencia {
  totalPagina: number;
  totalDownloads: number;
  eventos: AcessoTransferencia[];
}
