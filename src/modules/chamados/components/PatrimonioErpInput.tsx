"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";

import { buscarBensErpChamado } from "../services/chamados.service";
import type { BemErp } from "../types/chamados.types";
import styles from "./PatrimonioErpInput.module.css";

interface PatrimonioErpInputProps {
  id?: string;
  valor: string;
  onValorChange: (valor: string) => void;
  /* Escolheu um bem da lista (o valor já vem trocado para o patrimônio dele). */
  onEscolher?: (bem: BemErp) => void;
  /* Código da empresa do chamado; sem ela, a rota usa a de quem busca. */
  empresa?: string | null;
  /* Busca no ERP só com login -- sem login vira um campo de texto comum. */
  buscarNoErp: boolean;
  /* Descrição já gravada no chamado para o valor inicial (detalhe), mostrada até a pessoa digitar. */
  descricaoConhecida?: string | null;
  /* Campo na coluna da direita: a lista abre para a esquerda para não sair da tela. */
  listaParaEsquerda?: boolean;
  disabled?: boolean;
  placeholder?: string;
  onBlur?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

interface ResultadoBusca {
  termo: string;
  bens: BemErp[];
  erro: string | null;
}

const ROTULO_SITUACAO: Record<"BAIXADO" | "PARCIAL", string> = {
  BAIXADO: "Baixado no ERP",
  PARCIAL: "Baixa parcial no ERP",
};

function SeloSituacao({ situacao }: { situacao: BemErp["situacao"] }) {
  if (situacao !== "BAIXADO" && situacao !== "PARCIAL") return null;
  return <Badge variant={situacao === "BAIXADO" ? "danger" : "warning"}>{ROTULO_SITUACAO[situacao]}</Badge>;
}

/*
 * Nº de patrimônio com busca no ERP (bens da TBEM -- ver
 * src/lib/chamados/bens-erp.ts). Enquanto a pessoa digita (debounce de
 * 400 ms, a partir de 2 caracteres) aparece a lista de bens que batem
 * pelo código, pela etiqueta ou pelas palavras da descrição; quando o
 * texto é exatamente a etiqueta de um bem, a descrição e o local aparecem
 * embaixo do campo. O valor continua livre: etiqueta que o ERP não
 * conhece também é aceita.
 */
export function PatrimonioErpInput({
  id,
  valor,
  onValorChange,
  onEscolher,
  empresa,
  buscarNoErp,
  descricaoConhecida,
  listaParaEsquerda = false,
  disabled,
  placeholder,
  onBlur,
  onKeyDown,
}: PatrimonioErpInputProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [digitou, setDigitou] = useState(false);
  const [aberta, setAberta] = useState(false);
  const [destaque, setDestaque] = useState(-1);
  const [resultado, setResultado] = useState<ResultadoBusca | null>(null);
  const [escolhido, setEscolhido] = useState<BemErp | null>(null);

  const termo = valor.trim();
  const termoBusca = buscarNoErp && digitou && termo.length >= 2 ? termo : "";

  useEffect(() => {
    if (!termoBusca) return;
    let cancelado = false;

    const temporizador = setTimeout(() => {
      buscarBensErpChamado(termoBusca, empresa)
        .then((resposta) => {
          if (cancelado) return;
          setResultado({
            termo: termoBusca,
            bens: resposta.ok && resposta.data ? resposta.data : [],
            erro: resposta.ok ? null : (resposta.message ?? "Não foi possível consultar o ERP agora."),
          });
        })
        .catch(() => {
          if (!cancelado) setResultado({ termo: termoBusca, bens: [], erro: "Não foi possível consultar o ERP agora." });
        });
    }, 400);

    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [termoBusca, empresa]);

  useEffect(() => {
    function handleClickFora(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setAberta(false);
      }
    }

    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  const atual = resultado && resultado.termo === termoBusca ? resultado : null;
  const carregando = Boolean(termoBusca) && !atual;
  const bens = atual?.bens ?? [];
  const reconhecido =
    escolhido && escolhido.patrimonio.toUpperCase() === termo.toUpperCase()
      ? escolhido
      : (bens.find((bem) => bem.patrimonio.toUpperCase() === termo.toUpperCase()) ?? null);

  function escolher(bem: BemErp) {
    setEscolhido(bem);
    setAberta(false);
    setDestaque(-1);
    onValorChange(bem.patrimonio);
    onEscolher?.(bem);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const listaVisivel = aberta && bens.length > 0;

    if (listaVisivel && event.key === "ArrowDown") {
      event.preventDefault();
      setDestaque((atualDestaque) => Math.min(atualDestaque + 1, bens.length - 1));
      return;
    }

    if (listaVisivel && event.key === "ArrowUp") {
      event.preventDefault();
      setDestaque((atualDestaque) => Math.max(atualDestaque - 1, 0));
      return;
    }

    if (listaVisivel && event.key === "Enter" && destaque >= 0 && bens[destaque]) {
      event.preventDefault();
      escolher(bens[destaque]);
      return;
    }

    if (event.key === "Escape") {
      setAberta(false);
    }

    onKeyDown?.(event);
  }

  const mostrarLista = aberta && Boolean(termoBusca) && !carregando && (bens.length > 0 || Boolean(atual?.erro));

  return (
    <div className={styles.wrapper} ref={wrapperRef}>
      <Input
        id={id}
        value={valor}
        maxLength={50}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        role={buscarNoErp ? "combobox" : undefined}
        aria-expanded={buscarNoErp ? mostrarLista : undefined}
        onChange={(event) => {
          setDigitou(true);
          setAberta(true);
          setDestaque(-1);
          onValorChange(event.target.value.toUpperCase());
        }}
        onFocus={() => setAberta(true)}
        onBlur={onBlur}
        onKeyDown={handleKeyDown}
      />

      {mostrarLista && (
        <div
          className={[styles.lista, listaParaEsquerda ? styles.listaDireita : ""].filter(Boolean).join(" ")}
          role="listbox"
        >
          {atual?.erro ? (
            <p className={styles.aviso}>{atual.erro}</p>
          ) : (
            bens.map((bem, indice) => (
              <button
                type="button"
                role="option"
                aria-selected={indice === destaque}
                key={bem.patrimonio}
                className={[styles.item, indice === destaque ? styles.itemAtivo : ""].filter(Boolean).join(" ")}
                onMouseEnter={() => setDestaque(indice)}
                onMouseDown={(event) => {
                  /* mousedown + preventDefault: escolhe antes do blur do campo (que no detalhe já salvaria). */
                  event.preventDefault();
                  escolher(bem);
                }}
              >
                <span className={styles.itemTopo}>
                  <span className={styles.itemCodigo}>{bem.patrimonio}</span>
                  <span className={styles.itemDescricao}>{bem.descricao}</span>
                  <SeloSituacao situacao={bem.situacao} />
                </span>
                {(bem.local || bem.centroCusto) && (
                  <span className={styles.itemSub}>{[bem.local, bem.centroCusto].filter(Boolean).join(" · ")}</span>
                )}
              </button>
            ))
          )}
        </div>
      )}

      {reconhecido ? (
        <div className={styles.bem}>
          <span className={styles.bemLinha}>
            <span className={styles.bemDescricao}>{reconhecido.descricao}</span>
            <SeloSituacao situacao={reconhecido.situacao} />
          </span>
          {reconhecido.local && <span className={styles.bemSub}>{reconhecido.local}</span>}
        </div>
      ) : !digitou && descricaoConhecida ? (
        <div className={styles.bem}>
          <span className={styles.bemDescricao}>{descricaoConhecida}</span>
        </div>
      ) : atual && !atual.erro && termoBusca ? (
        <p className={styles.bemAviso}>
          {bens.length > 0
            ? "Escolha o bem na lista para conferir a etiqueta."
            : "Não encontrado entre os bens ativos do ERP — confira a etiqueta (o número vale mesmo assim)."}
        </p>
      ) : null}
    </div>
  );
}
