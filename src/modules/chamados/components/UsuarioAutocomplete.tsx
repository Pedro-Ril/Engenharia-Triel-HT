"use client";

import { useEffect, useRef, useState } from "react";

import { buscarUsuariosParaSelecao } from "../services/chamados.service";
import type { UsuarioParaSelecao } from "../services/chamados.service";
import styles from "./UsuarioAutocomplete.module.css";

interface UsuarioAutocompleteProps {
  placeholder?: string;
  disabled?: boolean;
  /*
   * Liga a regra de "pessoas em cópia": a busca passa a devolver só
   * gente do setor de quem está pesquisando, a menos que seja
   * administrador, atendente ou da gerência. Fora da cópia (o "abrir
   * em nome de"), continua enxergando todo mundo.
   */
  paraCopia?: boolean;
  /* Lista empurra o conteúdo em vez de flutuar -- usar dentro de Modal, cujo corpo rola e cortaria a lista. */
  listaNoFluxo?: boolean;
  /* Ids que não podem ser escolhidos (ex.: o solicitante, que nunca fica em cópia). */
  excluirIds?: (string | null | undefined)[];
  onSelecionar: (usuario: UsuarioParaSelecao) => void;
}

/* Busca no servidor com debounce de 400ms (não fetch-once-filtra-local, ao contrário de ClienteAutocomplete) -- a lista de usuários do portal é grande demais pra trazer inteira de uma vez. */
export function UsuarioAutocomplete({
  placeholder,
  disabled,
  paraCopia = false,
  listaNoFluxo = false,
  excluirIds,
  onSelecionar,
}: UsuarioAutocompleteProps) {
  const classeLista = listaNoFluxo ? `${styles.lista} ${styles.listaNoFluxo}` : styles.lista;
  const [termo, setTermo] = useState("");
  const [todosResultados, setResultados] = useState<UsuarioParaSelecao[]>([]);
  const excluidos = new Set((excluirIds ?? []).filter(Boolean).map((id) => String(id).toLowerCase()));
  const resultados = todosResultados.filter((usuario) => !excluidos.has(usuario.id.toLowerCase()));
  const [aviso, setAviso] = useState<string | null>(null);
  const [mostrarLista, setMostrarLista] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelado = false;

    /*
     * Sem debounce quando o termo está vazio -- é o caso logo após
     * selecionar alguém (selecionar() zera o termo) ou ao apagar o
     * campo, e o usuário costuma clicar de novo no input quase na
     * hora; esperar 400ms aqui deixava uma janela em que o dropdown
     * não tinha nenhum resultado pra mostrar (parecia "não abrir").
     */
    if (!termo.trim()) {
      buscarUsuariosParaSelecao("", paraCopia).then((resultado) => {
        if (cancelado) return;
        setResultados(resultado.usuarios);
        setAviso(resultado.aviso);
      });
      return () => {
        cancelado = true;
      };
    }

    const temporizador = setTimeout(() => {
      buscarUsuariosParaSelecao(termo, paraCopia).then((resultado) => {
        if (cancelado) return;
        setResultados(resultado.usuarios);
        setAviso(resultado.aviso);
      });
    }, 400);

    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [termo, paraCopia]);

  useEffect(() => {
    function handleClickFora(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setMostrarLista(false);
      }
    }

    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  function selecionar(usuario: UsuarioParaSelecao) {
    onSelecionar(usuario);
    setTermo("");
    setMostrarLista(false);
  }

  return (
    <div className={styles.wrapper} ref={wrapperRef}>
      <input
        type="text"
        className={styles.input}
        placeholder={placeholder ?? "Buscar por nome ou e-mail"}
        value={termo}
        disabled={disabled}
        autoComplete="off"
        onChange={(event) => {
          setTermo(event.target.value);
          setMostrarLista(true);
        }}
        onFocus={() => setMostrarLista(true)}
      />

      {mostrarLista && resultados.length === 0 && aviso && (
        <div className={classeLista}>
          <p className={styles.aviso}>{aviso}</p>
        </div>
      )}

      {mostrarLista && resultados.length > 0 && (
        <div className={classeLista}>
          {resultados.map((usuario) => (
            <button
              type="button"
              key={usuario.id}
              className={styles.item}
              onClick={() => selecionar(usuario)}
            >
              {usuario.nomeExibicao}
              {(usuario.email || usuario.departamento) && (
                <span className={styles.itemSub}>
                  {" — "}
                  {[usuario.departamento, usuario.email].filter(Boolean).join(" · ")}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
