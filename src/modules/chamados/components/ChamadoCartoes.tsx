"use client";

import Link from "next/link";

import type { ChamadoResumo } from "../types/chamados.types";
import { formatarDataHoraCompleta, formatarTempoRelativo } from "../utils/tempoRelativo";
import { PrioridadeBadge, StatusBadge } from "./ChamadoBadges";
import styles from "./ChamadoCartoes.module.css";

interface ChamadoCartao extends ChamadoResumo {
  /* Só a fila de atendimento sabe disso (ver ChamadoResumoFila). */
  temInteracaoNova?: boolean;
}

interface ChamadoCartoesProps {
  chamados: ChamadoCartao[];
  /* ?origem= do link (meus/atender) -- o detalhe usa para o "voltar" e o breadcrumb. */
  origem: "meus" | "atender";
  /* Linha de baixo: na fila interessa quem pediu; em "Meus chamados", o setor/categoria. */
  detalhe: (chamado: ChamadoCartao) => string;
}

/*
 * Lista de chamados em cartões -- a versão de celular das tabelas de
 * "Meus chamados" e da fila (as tabelas cortavam o status para fora da
 * tela). Cada cartão é um link inteiro, alvo grande para o dedo.
 */
export function ChamadoCartoes({ chamados, origem, detalhe }: ChamadoCartoesProps) {
  return (
    <ul className={styles.lista}>
      {chamados.map((chamado) => (
        <li key={chamado.id}>
          <Link href={`/chamados/${chamado.numero}?origem=${origem}`} className={styles.cartao}>
            <span className={styles.topo}>
              <span className={styles.numero}>
                {chamado.temInteracaoNova && (
                  <span className={styles.pontoNovo} title="Tem interação nova que você ainda não viu" />
                )}
                #{chamado.numero}
              </span>
              {/* "há X min" pode mudar de minuto entre o servidor e o navegador. */}
              <time
                className={styles.tempo}
                suppressHydrationWarning
                dateTime={chamado.atualizadoEm}
                title={`Atualizado em ${formatarDataHoraCompleta(chamado.atualizadoEm)}`}
              >
                {formatarTempoRelativo(chamado.atualizadoEm)}
              </time>
            </span>

            <span className={styles.titulo}>{chamado.titulo}</span>

            <span className={styles.selos}>
              <StatusBadge status={chamado.status} motivoPausa={chamado.motivoPausa} />
              <PrioridadeBadge prioridade={chamado.prioridade} />
            </span>

            <span className={styles.detalhe}>{detalhe(chamado)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
