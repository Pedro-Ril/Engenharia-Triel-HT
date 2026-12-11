"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  Boxes,
  Building2,
  ChartPie,
  DoorOpen,
  Download,
  Factory,
  FileSliders,
  Headset,
  Home,
  KeyRound,
  Layers,
  Megaphone,
  MonitorCog,
  PenTool,
  Plug,
  Puzzle,
  Printer,
  Send,
  Settings,
  TrafficCone,
  Timer,
  TrendingUp,
  Tv,
  Users,
  Warehouse,
} from "lucide-react";

import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { FormGrid } from "@/components/ui/FormGrid";
import { Loader } from "@/components/ui/Loader";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { Toast } from "@/components/ui/Toast";

import type { DownloadAdmin } from "@/modules/downloads/types/downloads.types";
import type { WikiArtigo, WikiTopico } from "@/modules/wiki/types/wiki.types";

import { buscarUsuarioAtual } from "@/modules/auth/services/auth.service";

import {
  buscarConfiguracaoAd,
  buscarConfiguracaoDb,
  buscarConfiguracaoFirebird,
  buscarConfiguracaoSmtp,
  buscarTemaPadrao,
  listarDownloadsAdmin,
  listarEmpresas,
  listarModulos,
  listarPermissoes,
  listarSetores,
  listarUsuarios,
  listarWikiArtigosAdmin,
  listarWikiTopicos,
} from "../services/adminPermissoes.service";
import type {
  ConfiguracaoAd,
  ConfiguracaoDb,
  ConfiguracaoFirebird,
  ConfiguracaoSmtp,
  Empresa,
  PortalModulo,
  PortalPermissao,
  PortalSetor,
  PortalUsuarioAdmin,
  TemaPadrao,
} from "../types/adminPermissoes.types";
import type { ToastState } from "../types/toast.types";
import { AdminNavegacao } from "./AdminNavegacao";
import type { GrupoNavegacaoAdmin } from "./AdminNavegacao";
import styles from "./AdminPermissoes.module.css";
import { DiretoriaPainel } from "./DiretoriaPainel";
import { AtendentesChamadosPainel } from "./AtendentesChamadosPainel";
import { AtualizacoesPainel } from "./AtualizacoesPainel";
import { ConfiguracoesPainel } from "./ConfiguracoesPainel";
import { DownloadsPainel } from "./DownloadsPainel";
import { EmpresasPainel } from "./EmpresasPainel";
import { MonitoramentoPainel } from "./MonitoramentoPainel";
import { PaineisBiPainel } from "./PaineisBiPainel";
import { PermissoesPainel } from "./PermissoesPainel";
import { SemaforoConfigPainel } from "./SemaforoConfigPainel";
import { CatracasPainel } from "./CatracasPainel";
import { SetoresModulosPainel } from "./SetoresModulosPainel";
import { TerminalFabricaPainel } from "./TerminalFabricaPainel";
import { DesenhoAprovacaoTemplatesPainel } from "./DesenhoAprovacaoTemplatesPainel";
import { EstoqueEquipamentosUsadosPainel } from "./EstoqueEquipamentosUsadosPainel";
import { TemposMaquinaPainel } from "./TemposMaquinaPainel";
import { TransferenciasAdminPainel } from "./TransferenciasAdminPainel";
import { UsuariosPainel } from "./UsuariosPainel";
import { WikiPainel } from "./WikiPainel";
import { TvCorporativaPainel } from "@/modules/tv-corporativa/components/TvCorporativaPainel";
import { WorkstationsNvidiaPainel } from "@/modules/workstations-nvidia/components/WorkstationsNvidiaPainel";
import { Plugins3dxPainel } from "@/modules/plugins-3dx/components/Plugins3dxPainel";
import { RotaAvulsaPainel } from "@/modules/rotas-avulsas/components/RotaAvulsaPainel";
import { ROTAS_AVULSAS } from "@/lib/rotas-avulsas/catalogo";
import { AssinaturasPainel } from "./AssinaturasPainel";

const toastInicial: ToastState = {
  open: false,
  variant: "success",
  title: "",
  description: "",
};

const PREFIXO_ROTA_AVULSA = "rota-avulsa:";

const GRUPOS_NAVEGACAO: GrupoNavegacaoAdmin[] = [
  {
    titulo: "Acessos",
    itens: [
      { valor: "permissoes", label: "Permissões", icon: <KeyRound size={16} /> },
      { valor: "usuarios", label: "Usuários", icon: <Users size={16} /> },
      {
        valor: "setores",
        label: "Setores e módulos",
        icon: <Layers size={16} />,
      },
      {
        valor: "empresas",
        label: "Empresas",
        icon: <Building2 size={16} />,
      },
    ],
  },
  {
    titulo: "Sistema",
    itens: [
      {
        valor: "configuracoes",
        label: "Configurações",
        icon: <Settings size={16} />,
      },
      {
        valor: "terminal-fabrica",
        label: "Terminal de Fábrica",
        icon: <Factory size={16} />,
      },
      {
        valor: "atualizacoes",
        label: "Atualizações",
        icon: <Megaphone size={16} />,
      },
      {
        valor: "downloads",
        label: "Downloads",
        icon: <Download size={16} />,
      },
      {
        valor: "chamados",
        label: "Chamados",
        icon: <Headset size={16} />,
      },
      {
        valor: "paineis-bi",
        label: "Painéis BI",
        icon: <ChartPie size={16} />,
      },
      {
        valor: "monitoramento",
        label: "Monitoramento",
        icon: <Activity size={16} />,
      },
      {
        valor: "wiki",
        label: "Wiki",
        icon: <BookOpen size={16} />,
      },
      {
        valor: "tv-corporativa",
        label: "TV Corporativa",
        icon: <Tv size={16} />,
      },
      {
        valor: "transferencia-arquivos",
        label: "Transferência de Arquivos",
        icon: <Send size={16} />,
      },
      {
        valor: "workstations-nvidia",
        label: "Workstations NVIDIA",
        icon: <MonitorCog size={16} />,
      },
      {
        valor: "plugins-3dx",
        label: "Plugins 3DX",
        icon: <Puzzle size={16} />,
      },
      {
        valor: "desenho-aprovacao-templates",
        label: "Templates de Desenho",
        icon: <FileSliders size={16} />,
      },
      {
        valor: "estoque-tipos-equipamento",
        label: "Estoque de Equipamentos",
        icon: <Warehouse size={16} />,
      },
      {
        valor: "tempos-maquina",
        label: "Tempos de Máquina",
        icon: <Timer size={16} />,
      },
      {
        valor: "semaforo-config",
        label: "Semáforo",
        icon: <TrafficCone size={16} />,
      },
      {
        valor: "catracas",
        label: "Catracas",
        icon: <DoorOpen size={16} />,
      },
      {
        valor: "assinaturas",
        label: "Assinaturas",
        icon: <PenTool size={16} />,
      },
      /* Tudo do centro de aprovações (escopo de quem solicita, cadastro de quem aprova, futuros tipos) vira aba dentro de DiretoriaPainel, não item novo aqui. */
      {
        valor: "diretoria",
        label: "Diretoria",
        icon: <TrendingUp size={16} />,
      },
    ],
  },
  /* Endpoints chamados por outros sistemas sem login (catálogo em src/lib/rotas-avulsas/catalogo.ts): um item por rota. */
  {
    titulo: "Rotas avulsas",
    itens: ROTAS_AVULSAS.map((rota) => ({
      valor: `${PREFIXO_ROTA_AVULSA}${rota.chave}`,
      label: rota.nome,
      icon: rota.chave === "impressao-pdf" ? <Printer size={16} /> : <Plug size={16} />,
    })),
  },
];

export function AdminPermissoesPage() {
  const [carregando, setCarregando] = useState(true);
  const [secao, setSecao] = useState("permissoes");
  const [toast, setToast] = useState<ToastState>(toastInicial);

  const [setores, setSetores] = useState<PortalSetor[]>([]);
  const [modulos, setModulos] = useState<PortalModulo[]>([]);
  const [usuarios, setUsuarios] = useState<PortalUsuarioAdmin[]>([]);
  const [permissoes, setPermissoes] = useState<PortalPermissao[]>([]);
  const [configuracaoAd, setConfiguracaoAd] = useState<ConfiguracaoAd | null>(
    null
  );
  const [configuracaoDb, setConfiguracaoDb] = useState<ConfiguracaoDb | null>(null);
  const [configuracaoFirebird, setConfiguracaoFirebird] = useState<ConfiguracaoFirebird | null>(null);
  const [configuracaoSmtp, setConfiguracaoSmtp] = useState<ConfiguracaoSmtp | null>(null);
  const [downloads, setDownloads] = useState<DownloadAdmin[]>([]);
  const [wikiArtigos, setWikiArtigos] = useState<WikiArtigo[]>([]);
  const [wikiTopicos, setWikiTopicos] = useState<WikiTopico[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [temaPadrao, setTemaPadrao] = useState<TemaPadrao | null>(null);
  const [emailUsuarioLogado, setEmailUsuarioLogado] = useState<string | null>(null);

  function mostrarFeedback(
    variant: ToastState["variant"],
    title: string,
    description: string
  ) {
    setToast({ open: true, variant, title, description });
  }

  useEffect(() => {
    async function carregar(mostrarLoader: boolean) {
      if (mostrarLoader) setCarregando(true);

      const [
        setoresData,
        modulosData,
        usuariosData,
        permissoesData,
        configuracaoAdData,
        configuracaoDbData,
        configuracaoFirebirdData,
        configuracaoSmtpData,
        downloadsData,
        wikiArtigosData,
        wikiTopicosData,
        empresasData,
        temaPadraoData,
        usuarioAtualData,
      ] = await Promise.all([
        listarSetores(),
        listarModulos(),
        listarUsuarios(),
        listarPermissoes(),
        buscarConfiguracaoAd(),
        buscarConfiguracaoDb(),
        buscarConfiguracaoFirebird(),
        buscarConfiguracaoSmtp(),
        listarDownloadsAdmin(),
        listarWikiArtigosAdmin(),
        listarWikiTopicos(),
        listarEmpresas(),
        buscarTemaPadrao(),
        buscarUsuarioAtual(),
      ]);

      setSetores(setoresData);
      setModulos(modulosData);
      setUsuarios(usuariosData);
      setPermissoes(permissoesData);
      setConfiguracaoAd(configuracaoAdData);
      setConfiguracaoDb(configuracaoDbData);
      setConfiguracaoFirebird(configuracaoFirebirdData);
      setConfiguracaoSmtp(configuracaoSmtpData);
      setDownloads(downloadsData);
      setWikiArtigos(wikiArtigosData);
      setWikiTopicos(wikiTopicosData);
      setEmpresas(empresasData);
      setTemaPadrao(temaPadraoData);
      setEmailUsuarioLogado(usuarioAtualData?.email ?? null);
      setCarregando(false);
    }

    carregar(true);

    /*
     * Não há controle de versão nas escritas — se outro admin
     * mexer nesses dados enquanto esta aba fica em segundo
     * plano, buscar de novo ao voltar reduz (sem eliminar) a
     * chance de sobrescrever uma mudança recente às cegas.
     */
    function aoFicarVisivel() {
      if (document.visibilityState === "visible") {
        carregar(false);
      }
    }

    document.addEventListener("visibilitychange", aoFicarVisivel);
    return () => document.removeEventListener("visibilitychange", aoFicarVisivel);
  }, []);

  if (carregando) {
    return (
      <PageContainer>
        <Loader label="Carregando dados de administração..." />
      </PageContainer>
    );
  }

  const setoresAtivos = setores.filter((setor) => setor.ativo).length;
  const modulosAtivos = modulos.filter((modulo) => modulo.ativo).length;

  return (
    <PageContainer>
      <PageHeader
        title="Administração"
        description="Acessos, usuários, setores, integrações e as demais configurações do portal, tudo num só lugar."
      />

      <Breadcrumb
        items={[
          { label: "Início", href: "/", icon: <Home /> },
          { label: "Administração" },
        ]}
      />

      <FormGrid columns={4}>
        <StatCard
          label="Setores ativos"
          value={setoresAtivos}
          description={`${setores.length} cadastrado(s) no total.`}
          icon={<Layers />}
        />

        <StatCard
          label="Módulos ativos"
          value={modulosAtivos}
          description={`${modulos.length} cadastrado(s) no total.`}
          icon={<Boxes />}
        />

        <StatCard
          label="Usuários"
          value={usuarios.length}
          description="Já logaram no portal ao menos uma vez."
          icon={<Users />}
        />

        <StatCard
          label="Permissões concedidas"
          value={permissoes.length}
          description="Acessos individuais liberados."
          icon={<KeyRound />}
        />
      </FormGrid>

      <div className={styles.paginaAdminGrid}>
        <AdminNavegacao
          grupos={GRUPOS_NAVEGACAO}
          ativo={secao}
          onSelecionar={setSecao}
        />

        <div className={styles.paginaAdminConteudo}>
          {secao === "permissoes" && (
            <PermissoesPainel
              setores={setores}
              modulos={modulos}
              usuarios={usuarios}
              permissoes={permissoes}
              onFeedback={mostrarFeedback}
              onPermissaoCriada={(permissao) =>
                setPermissoes((atual) => [...atual, permissao])
              }
              onPermissaoRemovida={(permissaoId) =>
                setPermissoes((atual) =>
                  atual.filter((item) => item.id !== permissaoId)
                )
              }
            />
          )}

          {secao === "usuarios" && (
            <UsuariosPainel
              usuarios={usuarios}
              permissoes={permissoes}
              empresas={empresas}
              onFeedback={mostrarFeedback}
              onUsuarioAtualizado={(usuario) =>
                setUsuarios((atual) =>
                  atual.map((item) =>
                    item.id === usuario.id ? usuario : item
                  )
                )
              }
              onUsuarioExcluido={(usuarioId) => {
                setUsuarios((atual) =>
                  atual.filter((item) => item.id !== usuarioId)
                );
                setPermissoes((atual) =>
                  atual.filter((item) => item.usuarioId !== usuarioId)
                );
              }}
              onUsuariosImportados={setUsuarios}
            />
          )}

          {secao === "setores" && (
            <SetoresModulosPainel
              setores={setores}
              modulos={modulos}
              onFeedback={mostrarFeedback}
              onSetorCriado={(setor) =>
                setSetores((atual) => [...atual, setor])
              }
              onSetorAtualizado={(setor) =>
                setSetores((atual) =>
                  atual.map((item) => (item.id === setor.id ? setor : item))
                )
              }
              onSetorExcluido={(setorId) =>
                setSetores((atual) =>
                  atual.filter((item) => item.id !== setorId)
                )
              }
              onModuloCriado={(modulo) =>
                setModulos((atual) => [...atual, modulo])
              }
              onModuloAtualizado={(modulo) =>
                setModulos((atual) =>
                  atual.map((item) =>
                    item.id === modulo.id ? modulo : item
                  )
                )
              }
              onModuloExcluido={(moduloId) =>
                setModulos((atual) =>
                  atual.filter((item) => item.id !== moduloId)
                )
              }
            />
          )}

          {secao === "empresas" && (
            <EmpresasPainel
              empresas={empresas}
              temaPadrao={temaPadrao}
              onFeedback={mostrarFeedback}
              onEmpresaCriada={(empresa) => setEmpresas((atual) => [...atual, empresa])}
              onEmpresaAtualizada={(empresa) =>
                setEmpresas((atual) =>
                  atual.map((item) => (item.id === empresa.id ? empresa : item))
                )
              }
              onTemaPadraoAtualizado={setTemaPadrao}
            />
          )}

          {secao === "configuracoes" && (
            <ConfiguracoesPainel
              configuracaoAd={configuracaoAd}
              configuracaoDb={configuracaoDb}
              configuracaoFirebird={configuracaoFirebird}
              configuracaoSmtp={configuracaoSmtp}
              emailUsuarioLogado={emailUsuarioLogado}
              onFeedback={mostrarFeedback}
              onConfiguracaoAdAtualizada={setConfiguracaoAd}
              onConfiguracaoDbAtualizada={setConfiguracaoDb}
              onConfiguracaoFirebirdAtualizada={setConfiguracaoFirebird}
              onConfiguracaoSmtpAtualizada={setConfiguracaoSmtp}
            />
          )}

          {secao === "terminal-fabrica" && (
            <TerminalFabricaPainel usuarios={usuarios} onFeedback={mostrarFeedback} />
          )}

          {secao === "atualizacoes" && (
            <AtualizacoesPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "downloads" && (
            <DownloadsPainel
              downloads={downloads}
              onFeedback={mostrarFeedback}
              onDownloadCriado={(download) =>
                setDownloads((atual) => [...atual, download])
              }
              onDownloadAtualizado={(download) =>
                setDownloads((atual) =>
                  atual.map((item) => (item.id === download.id ? download : item))
                )
              }
              onDownloadExcluido={(id) =>
                setDownloads((atual) => atual.filter((item) => item.id !== id))
              }
              onDownloadsRecarregados={setDownloads}
            />
          )}

          {secao === "chamados" && (
            <AtendentesChamadosPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "paineis-bi" && (
            <PaineisBiPainel usuarios={usuarios} onFeedback={mostrarFeedback} />
          )}

          {secao.startsWith(PREFIXO_ROTA_AVULSA) && (
            <RotaAvulsaPainel
              key={secao}
              chave={secao.slice(PREFIXO_ROTA_AVULSA.length)}
              onFeedback={mostrarFeedback}
            />
          )}

          {secao === "monitoramento" && (
            <MonitoramentoPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "wiki" && (
            <WikiPainel
              artigos={wikiArtigos}
              modulos={modulos}
              topicos={wikiTopicos}
              onFeedback={mostrarFeedback}
              onArtigoCriado={(artigo) => setWikiArtigos((atual) => [...atual, artigo])}
              onArtigoAtualizado={(artigo) =>
                setWikiArtigos((atual) =>
                  atual.map((item) => (item.id === artigo.id ? artigo : item))
                )
              }
              onArtigoExcluido={(id) =>
                setWikiArtigos((atual) => atual.filter((item) => item.id !== id))
              }
              onArtigosRecarregados={setWikiArtigos}
              onTopicoCriado={(topico) => setWikiTopicos((atual) => [...atual, topico])}
              onTopicoAtualizado={(topico) =>
                setWikiTopicos((atual) =>
                  atual.map((item) => (item.id === topico.id ? topico : item))
                )
              }
              onTopicoExcluido={(id) => {
                setWikiTopicos((atual) => atual.filter((item) => item.id !== id));
                setWikiArtigos((atual) =>
                  atual.map((artigo) =>
                    artigo.topicoId === id ? { ...artigo, topicoId: null, topicoNome: null } : artigo
                  )
                );
              }}
            />
          )}

          {secao === "tv-corporativa" && (
            <TvCorporativaPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "transferencia-arquivos" && (
            <TransferenciasAdminPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "workstations-nvidia" && (
            <WorkstationsNvidiaPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "plugins-3dx" && (
            <Plugins3dxPainel usuarios={usuarios} onFeedback={mostrarFeedback} />
          )}

          {secao === "desenho-aprovacao-templates" && (
            <DesenhoAprovacaoTemplatesPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "estoque-tipos-equipamento" && (
            <EstoqueEquipamentosUsadosPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "tempos-maquina" && <TemposMaquinaPainel onFeedback={mostrarFeedback} />}

          {secao === "semaforo-config" && (
            <SemaforoConfigPainel onFeedback={mostrarFeedback} />
          )}

          {secao === "catracas" && <CatracasPainel onFeedback={mostrarFeedback} />}

          {secao === "assinaturas" && <AssinaturasPainel onFeedback={mostrarFeedback} />}

          {secao === "diretoria" && (
            <DiretoriaPainel
              usuarios={usuarios}
              permissoes={permissoes}
              modulos={modulos}
              onFeedback={mostrarFeedback}
            />
          )}
        </div>
      </div>

      <Toast
        open={toast.open}
        variant={toast.variant}
        title={toast.title}
        description={toast.description}
        onClose={() => setToast((atual) => ({ ...atual, open: false }))}
      />
    </PageContainer>
  );
}
