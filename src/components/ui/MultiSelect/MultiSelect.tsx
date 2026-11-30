"use client";

import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

import styles from "./MultiSelect.module.css";

export interface MultiSelectOption {
  value: string;
  label: ReactNode;
  /* Texto usado pela busca e pelo resumo do gatilho quando o label não é texto puro. */
  texto?: string;
  /* Complemento à direita (ex.: contagem). */
  detalhe?: ReactNode;
}

interface MultiSelectProps {
  value: string[];
  options: MultiSelectOption[];
  onValueChange: (value: string[]) => void;
  /* Mostrado quando nada está marcado (ex.: "Todas as origens"). */
  placeholder?: string;
  /* Gatilho com 2 ou mais marcados (ex.: n => `${n} origens`). */
  resumoMultiplos?: (quantidade: number) => string;
  /* Campo de busca no topo da lista. Padrão: só com mais de 8 opções. */
  buscavel?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

interface Posicao {
  top: number;
  left: number;
  width: number;
}

function textoDaOpcao(option: MultiSelectOption): string {
  if (option.texto !== undefined) return option.texto;
  return typeof option.label === "string" ? option.label : option.value;
}

/*
 * Variante de múltipla escolha do Dropdown (mesmo gatilho, mesmo menu
 * flutuante em portal): cada opção liga/desliga sem fechar o menu, e
 * nada marcado significa "todos" -- o placeholder diz isso. Para filtros
 * de lista em que a pessoa quer combinar mais de um valor.
 */
export function MultiSelect({
  value,
  options,
  onValueChange,
  placeholder = "Todos",
  resumoMultiplos = (quantidade) => `${quantidade} selecionados`,
  buscavel,
  disabled = false,
  className = "",
  "aria-label": ariaLabel,
}: MultiSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);

  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [posicao, setPosicao] = useState<Posicao | null>(null);
  const [busca, setBusca] = useState("");

  const comBusca = buscavel ?? options.length > 8;

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPosicao(null);
      return;
    }

    function atualizarPosicao() {
      const trigger = triggerRef.current;
      if (!trigger) return;

      /* Pode ser mais largo que o gatilho (rótulos longos), sem sair da tela. */
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 340), window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      setPosicao({ top: rect.bottom + 6, left, width });
    }

    const frame = window.requestAnimationFrame(atualizarPosicao);
    window.addEventListener("resize", atualizarPosicao);
    window.addEventListener("scroll", atualizarPosicao, true);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", atualizarPosicao);
      window.removeEventListener("scroll", atualizarPosicao, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handleClickFora(event: MouseEvent) {
      const alvo = event.target as Node;
      if (!triggerRef.current?.contains(alvo) && !menuRef.current?.contains(alvo)) {
        setOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickFora);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickFora);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  /* Busca ganha o foco assim que o menu aparece. */
  useEffect(() => {
    if (open && posicao && comBusca) buscaRef.current?.focus();
  }, [open, posicao, comBusca]);

  function alternarMenu() {
    if (!open) setBusca("");
    setOpen((atual) => !atual);
  }

  function alternar(valor: string) {
    onValueChange(value.includes(valor) ? value.filter((v) => v !== valor) : [...value, valor]);
  }

  const marcados = options.filter((option) => value.includes(option.value));
  const termo = busca.trim().toLowerCase();
  const visiveis = termo
    ? options.filter((option) => textoDaOpcao(option).toLowerCase().includes(termo))
    : options;

  const resumo =
    marcados.length === 0
      ? null
      : marcados.length === 1
        ? marcados[0].label
        : resumoMultiplos(marcados.length);

  const triggerClassName = [styles.trigger, className].filter(Boolean).join(" ");

  return (
    <div className={styles.wrapper}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={marcados.length > 1 ? marcados.map(textoDaOpcao).join(", ") : undefined}
        onClick={alternarMenu}
      >
        <span className={resumo ? styles.valor : styles.placeholder}>{resumo ?? placeholder}</span>

        <ChevronDown
          size={16}
          className={styles.chevron}
          style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
        />
      </button>

      {mounted &&
        open &&
        createPortal(
          <div
            ref={menuRef}
            className={styles.menu}
            style={
              posicao
                ? { top: posicao.top, left: posicao.left, width: posicao.width }
                : { visibility: "hidden" }
            }
          >
            {comBusca && (
              <label className={styles.busca}>
                <Search size={14} aria-hidden="true" />
                <input
                  ref={buscaRef}
                  value={busca}
                  placeholder="Filtrar a lista..."
                  onChange={(event) => setBusca(event.target.value)}
                />
              </label>
            )}

            <div role="listbox" aria-multiselectable="true" className={styles.lista}>
              {visiveis.length === 0 ? (
                <p className={styles.vazio}>Nada encontrado.</p>
              ) : (
                visiveis.map((option) => {
                  const marcado = value.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={marcado}
                      className={styles.item}
                      onClick={() => alternar(option.value)}
                    >
                      <span className={styles.caixa} aria-hidden="true">
                        {marcado && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className={styles.rotulo}>{option.label}</span>
                      {option.detalhe !== undefined && <span className={styles.detalhe}>{option.detalhe}</span>}
                    </button>
                  );
                })
              )}
            </div>

            {value.length > 0 && (
              <div className={styles.rodape}>
                <span>
                  {value.length} {value.length === 1 ? "marcado" : "marcados"}
                </span>
                <button type="button" onClick={() => onValueChange([])}>
                  Limpar seleção
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
