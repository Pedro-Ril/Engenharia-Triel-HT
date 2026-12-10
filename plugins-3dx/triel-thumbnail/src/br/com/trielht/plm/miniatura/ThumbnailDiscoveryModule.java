package br.com.trielht.plm.miniatura;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Db;
import br.com.trielht.plm.core.Job;
import br.com.trielht.plm.core.JobQueue;
import br.com.trielht.plm.core.Mx;
import br.com.trielht.plm.core.PluginConfig;
import br.com.trielht.plm.core.PluginModule;
import br.com.trielht.plm.core.Release;
import br.com.trielht.plm.core.Report;
import br.com.trielht.plm.core.ThumbnailEvents;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Miniaturas: busca (plugin "thumbnail-discovery"). Acha os itens SOLIDWORKS sem miniatura e coloca na fila do
 * gerador ("thumbnail-builder", o agente Windows que roda o lote PLMThumbnailBuilder da Dassault). O 3DSpace nunca
 * pega esses trabalhos: a fila do nucleo so entrega trabalhos dos plugins carregados no proprio no.
 *
 * Busca periodica (a cada intervaloMin): itens alterados desde a busca anterior (com 30 min de folga; na subida do
 * no, as ultimas recuperarHoras). Com dois nos, so o primeiro (por nome) com heartbeat recente busca.
 * Carga antiga (acao no Portal, trabalho da fila com {"acao":"carga_antiga","de":"AAAA-MM-DD","ate":"AAAA-MM-DD"}):
 * a mesma busca, dia a dia, no periodo pedido, com gatilho carga_antiga (o gerador atende depois das novas).
 * Gerar um item (acao no Portal, {"acao":"gerar","nome":"prd-..."}): a ultima revisao vai para o gerador com
 * gatilho manual, mesmo com miniatura (refazer uma errada).
 *
 * Modos: DESLIGADO = nao busca; SIMULACAO = busca e registra o que enfileiraria; ATIVO = enfileira (se o gerador
 * estiver ligado). Parametros: papel, intervaloMin, maxPorRodada, origem, recuperarHoras, maxItensCarga.
 */
public class ThumbnailDiscoveryModule implements PluginModule {

    public static final String KEY = "thumbnail-discovery";
    public static final String VERSION = "0.1.6";
    private static final int OVERLAP_MIN = 30;

    private ScheduledExecutorService timer;
    private volatile LocalDateTime lastScanStart;
    private volatile long lastScanAt;
    private volatile long lastErrorAt;
    private volatile long lastVerifyAt;

    @Override
    public String key() {
        return KEY;
    }

    @Override
    public String version() {
        return VERSION;
    }

    @Override
    public List<String> requires() {
        // a regra "tem miniatura" e a mesma deste servico da Dassault (PLMDerivedObjRepresentation do item/3DShape)
        return List.of("com.dassault_systemes.enovia.compare.CompareWebService#fetchThumbnailUrl");
    }

    @Override
    public List<Release> releases() {
        return List.of(Release.of("0.1.6", "2026-12-10", "Miniatura que não apareceu depois do lote (em geral, "
                        + "conjunto sem geometria) não é mais falha: a execução do gerador fica concluída, com o item "
                        + "\"sem miniatura\" no detalhe, e a busca conta o item como já tentado."),
                Release.of("0.1.5", "2026-11-29", "Ação \"Gerar miniatura de um item\" pelo Portal: manda a "
                        + "última revisão do item para o gerador, mesmo que ele já tenha miniatura (para refazer uma "
                        + "miniatura errada)."),
                Release.of("0.1.4", "2026-11-29", "Conferência sem ler a tabela de itens (o login dos plugins só "
                        + "insere nela): a marca fica nos parâmetros da execução; erro na conferência não atrasa a busca."),
                Release.of("0.1.3", "2026-11-29", "Conferência das gerações: a cada 2 min, as miniaturas que o "
                        + "gerador concluiu são conferidas no 3DSpace; sem imagem, a execução vira falha (o lote da Dassault "
                        + "devolve OK mesmo quando não desenha nada, ex.: conjunto sem geometria)."),
                Release.of("0.1.2", "2026-11-28", "Só a última revisão de cada item vai para o gerador (o "
                        + "filtro da consulta deixava passar revisões antigas); itens que o gerador só simulou voltam "
                        + "para a fila quando ele passa para Ativo."),
                Release.of("0.1.1", "2026-11-28", "Cada busca vai para o log do 3DSpace; a primeira do nó e um "
                        + "resumo por hora vão para os eventos do Portal (as buscas sem nada novo não viram execução)."),
                Release.of("0.1.0", "2026-11-28", "Busca os itens SOLIDWORKS (última revisão) sem miniatura e "
                + "coloca na fila do gerador de miniaturas. Busca periódica e carga antiga por período, pelo Portal."));
    }

    @Override
    public void start() {
        timer = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "triel-thumbnail-discovery");
            t.setDaemon(true);
            return t;
        });
        timer.scheduleWithFixedDelay(this::tick, 2, 1, TimeUnit.MINUTES);
    }

    @Override
    public void stop() {
        if (timer != null) timer.shutdownNow();
    }

    // ------------------------------------------------------------------ busca periodica

    private void tick() {
        try {
            PluginConfig.Settings cfg = PluginConfig.of(KEY);
            if (cfg.off()) return;
            long now = System.currentTimeMillis();
            int every = Math.max(1, cfg.integer("intervaloMin", 10));
            if (now - lastErrorAt < 5 * 60_000L) return; // depois de erro, espera 5 min
            boolean verify = now - lastVerifyAt >= 2 * 60_000L;
            boolean scan = now - lastScanAt >= every * 60_000L;
            if ((!verify && !scan) || !isScanNode()) return;
            if (verify) {
                lastVerifyAt = now;
                try {
                    verify(cfg);
                } catch (Throwable e) { // a conferencia nunca segura a busca
                    String msg = "conferência das gerações falhou: " + Core.rootMessage(e);
                    Core.LOG.warn("[TRIEL-{}] {}", KEY, msg);
                    ThumbnailEvents.event(KEY, "aviso", msg, null);
                }
            }
            if (!scan) return;
            lastScanAt = now;
            LocalDateTime ate = LocalDateTime.now();
            LocalDateTime de = lastScanStart == null
                    ? ate.minusHours(Math.max(1, cfg.integer("recuperarHoras", 24)))
                    : lastScanStart.minusMinutes(OVERLAP_MIN);
            scan(cfg, de, ate);
            lastScanStart = ate;
        } catch (Throwable e) {
            lastErrorAt = System.currentTimeMillis();
            String msg = "busca de itens sem miniatura falhou: " + Core.rootMessage(e);
            Core.LOG.warn("[TRIEL-{}] {}", KEY, msg);
            ThumbnailEvents.event(KEY, "aviso", msg, null);
        }
    }

    private void scan(PluginConfig.Settings cfg, LocalDateTime de, LocalDateTime ate) throws Exception {
        String role = cfg.text("papel", "ctx::VPLMAdmin.Company Name.Default");
        Mx.asSystem(role, ctx -> {
            Discovery.Result r = Discovery.find(ctx, de, ate, Math.max(1, cfg.integer("maxPorRodada", 200)),
                    !cfg.text("origem", "SOLIDWORKS").isBlank());
            String periodo = "Últimos " + java.time.Duration.between(de, ate).toMinutes() + " min";
            Core.LOG.info("[TRIEL-{}] {}", KEY, Discovery.summary(r, periodo));
            hourly(r, periodo);
            if (r.novos.isEmpty() && r.naoConfirmados.isEmpty()) return; // nada a registrar (sem execucao vazia)
            Job job = Job.of(KEY, "descoberta", cfg.mode);
            job.objectName = "Busca periódica";
            Report rep = JobQueue.startInline(job);
            int n = Discovery.enqueue(r, "descoberta", cfg, rep);
            rep.summary(Discovery.summary(r, periodo) + (n > 0 ? "; " + n + " na fila do gerador" : ""));
            JobQueue.recordFinished(rep);
        });
    }

    // resumo por hora no registro de eventos (as rodadas sem nada novo nao viram execucao)
    private final int[] hour = new int[5]; // rodadas, encontrados, com miniatura, novos, nao confirmados
    private long hourStart = System.currentTimeMillis();
    private String firstSample;

    private synchronized void hourly(Discovery.Result r, String periodo) {
        hour[0]++;
        hour[1] += r.encontrados;
        hour[2] += r.comMiniatura;
        hour[3] += r.novos.size();
        hour[4] += r.naoConfirmados.size();
        if (firstSample == null) { // a primeira rodada do no leva a amostra do que o 3DSpace devolveu
            firstSample = String.join("\n", r.amostra);
            ThumbnailEvents.event(KEY, "info", "Primeira busca do nó: " + Discovery.summary(r, periodo),
                    firstSample.isEmpty() ? null : firstSample);
        }
        if (System.currentTimeMillis() - hourStart < 3_600_000L) return;
        ThumbnailEvents.event(KEY, "info", "Busca na última hora: " + hour[0] + " rodada(s); " + hour[1]
                + " item(ns) alterado(s); " + hour[2] + " com miniatura; " + hour[3] + " para o gerador; " + hour[4]
                + " não confirmado(s)", null);
        java.util.Arrays.fill(hour, 0);
        hourStart = System.currentTimeMillis();
    }

    /** Conferencia das geracoes concluidas (ver Verificacao); o resultado vai para a propria execucao do gerador. */
    private void verify(PluginConfig.Settings cfg) throws Exception {
        String role = cfg.text("papel", "ctx::VPLMAdmin.Company Name.Default");
        Mx.asSystem(role, ctx -> {
            int[] r = Verificacao.run(ctx);
            if (r[0] + r[1] == 0) return;
            String msg = "Conferência das gerações: " + r[0] + " miniatura(s) confirmada(s); " + r[1]
                    + " sem miniatura (execução marcada como falha)";
            Core.LOG.info("[TRIEL-{}] {}", KEY, msg);
            ThumbnailEvents.event(KEY, r[1] > 0 ? "aviso" : "info", msg, null);
        });
    }

    /** Com dois nos, so busca o primeiro (por nome) entre os que deram sinal nos ultimos 3 min. */
    private static boolean isScanNode() {
        if (!Db.configured()) return true;
        try {
            String first = Db.with(c -> {
                try (PreparedStatement st = c.prepareStatement("SELECT TOP (1) [no] FROM dbo.portal_3dx_plugins_nos "
                        + "WHERE [plugin_chave] = ? AND [ambiente] = ? AND [ultimo_contato] > DATEADD(MINUTE, -3, SYSDATETIME()) "
                        + "ORDER BY [no]")) {
                    st.setString(1, KEY);
                    st.setString(2, Core.ambiente());
                    try (ResultSet rs = st.executeQuery()) {
                        return rs.next() ? rs.getString(1) : null;
                    }
                }
            });
            return first == null || first.equals(Core.node());
        } catch (Exception e) {
            return true; // sem banco a busca falha logo adiante e registra o motivo
        }
    }

    // ------------------------------------------------------------------ carga antiga (fila)

    @Override
    public void run(Job job, Report rep, PluginConfig.Settings cfg) throws Exception {
        String action = job.param("acao", "");
        if ("gerar".equals(action)) {
            generate(job, rep, cfg);
            return;
        }
        if (!"carga_antiga".equals(action)) {
            rep.ignore("Ação desconhecida: " + job.param("acao", "(nenhuma)"));
            return;
        }
        LocalDate de = LocalDate.parse(job.param("de", ""));
        LocalDate ate = LocalDate.parse(job.param("ate", ""));
        if (ate.isBefore(de)) {
            rep.fail("Período inválido: " + de + " a " + ate);
            return;
        }
        int max = (int) job.paramLong("maxItens", cfg.integer("maxItensCarga", 5000));
        String role = cfg.text("papel", "ctx::VPLMAdmin.Company Name.Default");
        boolean xcad = !cfg.text("origem", "SOLIDWORKS").isBlank();
        int[] tot = new int[5]; // encontrados, com miniatura, novos, ja tentados, enfileirados
        Mx.asSystem(role, ctx -> {
            for (LocalDate d = de; !d.isAfter(ate) && tot[2] < max; d = d.plusDays(1)) {
                rep.touch();
                Discovery.Result r = Discovery.find(ctx, d.atStartOfDay(), d.plusDays(1).atStartOfDay(), 2000, xcad);
                if (r.novos.size() > max - tot[2]) r.novos.subList(max - tot[2], r.novos.size()).clear();
                tot[0] += r.encontrados;
                tot[1] += r.comMiniatura;
                tot[2] += r.novos.size();
                tot[3] += r.jaTentados.size() + r.naoConfirmados.size();
                tot[4] += Discovery.enqueue(r, "carga_antiga", cfg, rep);
            }
        });
        rep.summary("Carga antiga " + de + " a " + ate + ": " + tot[0] + " encontrados; " + tot[1] + " com miniatura; "
                + tot[2] + " sem miniatura" + (tot[2] >= max ? " (limite " + max + ")" : "") + "; " + tot[3]
                + " já tentados hoje; " + tot[4] + " na fila do gerador");
    }

    // ------------------------------------------------------------------ gerar um item (fila)

    /**
     * Acao manual {"acao":"gerar","nome":"prd-..."}: manda a ultima revisao do item para o gerador mesmo que ele ja
     * tenha miniatura (ex.: refazer uma miniatura errada) e sem olhar as tentativas das ultimas 24 h.
     */
    private void generate(Job job, Report rep, PluginConfig.Settings cfg) throws Exception {
        String name = job.param("nome", job.objectName);
        if (name == null || name.isBlank()) {
            rep.fail("Informe o nome do item");
            return;
        }
        String role = cfg.text("papel", "ctx::VPLMAdmin.Company Name.Default");
        Mx.asSystem(role, ctx -> {
            Discovery.Item it = Discovery.findByName(ctx, name);
            if (it == null) {
                rep.fail("Item " + name.trim() + " não encontrado (Physical Product)");
                return;
            }
            job.objectPid = it.pid();
            job.objectId = it.id();
            job.objectType = "VPMReference";
            job.objectName = it.name();
            job.objectRevision = it.revision();
            job.objectTitle = it.title();
            boolean had = Discovery.hasThumbnail(ctx, it);
            Discovery.Result r = new Discovery.Result();
            r.encontrados = 1;
            if (had) r.comMiniatura = 1;
            r.novos.add(it);
            int n = Discovery.enqueue(r, "manual", cfg, rep);
            rep.summary(it.name() + " " + it.revision() + " '" + it.title() + "': "
                    + (had ? "já tinha miniatura (pedido para refazer)" : "sem miniatura")
                    + (n > 0 ? "; na fila do gerador" : "; não enfileirado (ver o item)"));
        });
    }
}
