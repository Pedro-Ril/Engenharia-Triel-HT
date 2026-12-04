/* Espelha src/lib/consulta-ordem-fabricacao/tipos.ts e arquivos.ts. */

/* Tipo de produto, para a Administração (a consulta não vê a pasta). */
export interface TipoProdutoOfAdmin {
  id: string;
  nome: string;
  pasta: string;
  ativo: boolean;
  atualizadoEm: string | null;
  atualizadoPor: string | null;
}

/* Resultado da busca: as planilhas do número dentro de um tipo de produto. */
export interface OrdensDoTipo {
  tipoId: string;
  tipoNome: string;
  arquivos: ArquivoOrdemFabricacao[];
}

export interface ArquivoOrdemFabricacao {
  /* Caminho relativo à pasta do tipo -- é o que volta para pedir o PDF. */
  arquivo: string;
  nome: string;
  /* Subpasta dentro da pasta do tipo ("" = direto na pasta). */
  subpasta: string;
  modificadoEm: string;
  tamanho: number;
}
