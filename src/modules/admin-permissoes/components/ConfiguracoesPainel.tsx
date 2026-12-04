"use client";

import { useState } from "react";
import {
  Boxes,
  ClipboardList,
  Database,
  FileSearch,
  FileSpreadsheet,
  FolderTree,
  KeyRound,
  Mail,
  PackageSearch,
  Send,
  Shuffle,
  Users,
  Wrench,
} from "lucide-react";

import { SegmentedTabs } from "@/components/ui/SegmentedTabs";

import type {
  ConfiguracaoAd,
  ConfiguracaoDb,
  ConfiguracaoFirebird,
  ConfiguracaoSmtp,
} from "../types/adminPermissoes.types";
import type { FeedbackHandler } from "../types/toast.types";
import { ConfiguracaoAdPainel } from "./ConfiguracaoAdPainel";
import { ConfiguracaoDbPainel } from "./ConfiguracaoDbPainel";
import { ConfiguracaoFirebirdPainel } from "./ConfiguracaoFirebirdPainel";
import { ConfiguracaoSmtpPainel } from "./ConfiguracaoSmtpPainel";
import { ConferenciaDerivadosConfigPainel } from "./ConferenciaDerivadosConfigPainel";
import { EngenhariaVersatilConfigPainel } from "./EngenhariaVersatilConfigPainel";
import { EstruturaSubstituicaoConfigPainel } from "./EstruturaSubstituicaoConfigPainel";
import { IntegraLantekConfigPainel } from "./IntegraLantekConfigPainel";
import { IntegraTubestConfigPainel } from "./IntegraTubestConfigPainel";
import { ManutencaoPainel } from "./ManutencaoPainel";
import { MateriaPrimaConfigPainel } from "./MateriaPrimaConfigPainel";
import { OrdemFabricacaoConfigPainel } from "./OrdemFabricacaoConfigPainel";
import { TransferenciaConfigPainel } from "./TransferenciaConfigPainel";

interface ConfiguracoesPainelProps {
  configuracaoAd: ConfiguracaoAd | null;
  configuracaoDb: ConfiguracaoDb | null;
  configuracaoFirebird: ConfiguracaoFirebird | null;
  configuracaoSmtp: ConfiguracaoSmtp | null;
  emailUsuarioLogado: string | null;
  onFeedback: FeedbackHandler;
  onConfiguracaoAdAtualizada: (configuracao: ConfiguracaoAd) => void;
  onConfiguracaoDbAtualizada: (configuracao: ConfiguracaoDb) => void;
  onConfiguracaoFirebirdAtualizada: (configuracao: ConfiguracaoFirebird) => void;
  onConfiguracaoSmtpAtualizada: (configuracao: ConfiguracaoSmtp) => void;
}

type AbaConfiguracao =
  | "ad"
  | "banco"
  | "firebird"
  | "smtp"
  | "materia-prima"
  | "estrutura"
  | "lantek"
  | "tubest"
  | "derivados"
  | "versatil"
  | "transferencia"
  | "ordem-fabricacao"
  | "manutencao";

const ABAS: { valor: AbaConfiguracao; label: string; icon: typeof KeyRound }[] = [
  { valor: "ad", label: "Active Directory", icon: KeyRound },
  { valor: "banco", label: "Banco de dados", icon: Database },
  { valor: "firebird", label: "Firebird (ERP/RH)", icon: Users },
  { valor: "smtp", label: "E-mail (SMTP)", icon: Mail },
  { valor: "manutencao", label: "Manutenção", icon: Wrench },
  { valor: "materia-prima", label: "Matéria-Prima", icon: PackageSearch },
  { valor: "estrutura", label: "Estrutura", icon: Shuffle },
  { valor: "lantek", label: "Integração Lantek", icon: FileSpreadsheet },
  { valor: "tubest", label: "Integração TuBest", icon: Boxes },
  { valor: "derivados", label: "Arquivos Derivados", icon: FileSearch },
  { valor: "versatil", label: "Engenharia Versátil", icon: FolderTree },
  { valor: "transferencia", label: "Transferência de Arquivos", icon: Send },
  { valor: "ordem-fabricacao", label: "Ordem de Fabricação", icon: ClipboardList },
];

export function ConfiguracoesPainel({
  configuracaoAd,
  configuracaoDb,
  configuracaoFirebird,
  configuracaoSmtp,
  emailUsuarioLogado,
  onFeedback,
  onConfiguracaoAdAtualizada,
  onConfiguracaoDbAtualizada,
  onConfiguracaoFirebirdAtualizada,
  onConfiguracaoSmtpAtualizada,
}: ConfiguracoesPainelProps) {
  const [aba, setAba] = useState<AbaConfiguracao>("ad");

  return (
    <>
      <SegmentedTabs
        itens={ABAS.map((item) => ({
          valor: item.valor,
          label: item.label,
          icon: <item.icon size={15} />,
        }))}
        ativo={aba}
        onSelecionar={setAba}
      />

      <div style={{ marginTop: 20 }}>
        {aba === "ad" && (
          <ConfiguracaoAdPainel
            configuracaoAd={configuracaoAd}
            onFeedback={onFeedback}
            onConfiguracaoAtualizada={onConfiguracaoAdAtualizada}
          />
        )}

        {aba === "banco" && (
          <ConfiguracaoDbPainel
            configuracaoDb={configuracaoDb}
            onFeedback={onFeedback}
            onConfiguracaoAtualizada={onConfiguracaoDbAtualizada}
          />
        )}

        {aba === "firebird" && (
          <ConfiguracaoFirebirdPainel
            configuracaoFirebird={configuracaoFirebird}
            onFeedback={onFeedback}
            onConfiguracaoAtualizada={onConfiguracaoFirebirdAtualizada}
          />
        )}

        {aba === "smtp" && (
          <ConfiguracaoSmtpPainel
            configuracaoSmtp={configuracaoSmtp}
            emailUsuarioLogado={emailUsuarioLogado}
            onFeedback={onFeedback}
            onConfiguracaoAtualizada={onConfiguracaoSmtpAtualizada}
          />
        )}

        {aba === "materia-prima" && <MateriaPrimaConfigPainel onFeedback={onFeedback} />}

        {aba === "estrutura" && <EstruturaSubstituicaoConfigPainel onFeedback={onFeedback} />}

        {aba === "lantek" && <IntegraLantekConfigPainel onFeedback={onFeedback} />}

        {aba === "tubest" && <IntegraTubestConfigPainel onFeedback={onFeedback} />}

        {aba === "derivados" && <ConferenciaDerivadosConfigPainel onFeedback={onFeedback} />}

        {aba === "versatil" && <EngenhariaVersatilConfigPainel onFeedback={onFeedback} />}

        {aba === "transferencia" && <TransferenciaConfigPainel onFeedback={onFeedback} />}

        {aba === "ordem-fabricacao" && <OrdemFabricacaoConfigPainel onFeedback={onFeedback} />}

        {aba === "manutencao" && <ManutencaoPainel onFeedback={onFeedback} />}
      </div>
    </>
  );
}
