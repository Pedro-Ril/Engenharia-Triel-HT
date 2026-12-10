package br.com.trielht.plm.linkable;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Db;
import br.com.trielht.plm.core.Job;
import br.com.trielht.plm.core.JobQueue;
import br.com.trielht.plm.core.LinkableEvents;
import br.com.trielht.plm.core.Mx;
import br.com.trielht.plm.core.PluginConfig;
import br.com.trielht.plm.core.PluginModule;
import br.com.trielht.plm.core.Release;
import br.com.trielht.plm.core.Report;

import jakarta.json.Json;

import matrix.db.Context;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Visualizacao 3D (plugin "linkable-refresh"): gera o linkable (ExactGeometry, o que o 3D na web abre) das pecas
 * SOLIDWORKS que estao sem ele ou com ele defasado. A regra de salvamento da Dassault (onXCADSave) ja pede o linkable
 * a cada salvamento, mas o job falha ou fica sem ninguem para converter (no dev, ago/2026: 157 falhas sem executor,
 * 55 parados); este plugin acha os buracos e pede de novo, pelo mesmo caminho do botao "Gerar" (ver Geracao).
 *
 * Ciclo (no primeiro no, por nome, entre os que deram sinal nos ultimos 3 min):
 * - busca (a cada intervaloMin): 3DShapes alterados desde a busca anterior -> lista de pendencias do Portal
 *   (portal_3dx_linkable_pendencias); familias que ficaram em dia saem da lista;
 * - envio: tira da lista ate maxPorRodada familias paradas ha esperaMin (tempo para o job do proprio salvamento) e,
 *   se a fila do conversor tiver menos de limiteFila jobs de linkable, enfileira um trabalho por familia;
 * - trabalho (um por familia): confere de novo, pula se ja houver job da familia no conversor, cria o job (Ativo) ou
 *   so registra o que pediria (Simulacao);
 * - conferencia (a cada 5 min): job concluido e linkable em dia = confirmado (sai da lista); job com falha, concluido
 *   sem linkable ou parado alem de prazoConversorHoras = falha (aviso "Falha do plugin"; a mesma versao nao e pedida
 *   de novo sozinha -- so se a peca for salva de novo ou pelo botao Gerar no Portal);
 * - varredura completa (todo dia na horaVarredura e pela acao no Portal): a base inteira, com os totais em
 *   portal_3dx_linkable_censo (os numeros da tela, inclusive em Simulacao).
 *
 * Modos: DESLIGADO = nada; SIMULACAO = busca, varredura e lista funcionam, nenhum job e criado; ATIVO = cria os jobs.
 */
public class LinkableRefreshModule implements PluginModule {

    public static final String KEY = "linkable-refresh";
    public static final String VERSION = "0.1.1";
    private static final String ROLE = "ctx::VPLMAdmin.Company Name.Default";
    private static final int OVERLAP_MIN = 30;

    private ScheduledExecutorService timer;
    private volatile LocalDateTime lastScanStart;
    private volatile long lastScanAt;
    private volatile long lastCheckAt;
    private volatile long lastErrorAt;
    private volatile boolean firstScan = true;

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
        // o mesmo caminho do botao "Gerar" (ver Geracao): se a Dassault mudar essas classes, o autoteste avisa
        return List.of("com.dassault_systemes.dojobservices.PLMDerivedFormatJobServices#createDerivedFormatJobs",
                "com.dassault_systemes.dojobservices.PLMDerivedFormatJobServices#getApplicableRules",
                "com.dassault_systemes.donavservices.ENODOJobCompletionServices#GetFamilyIds",
                "com.dassault_systemes.donavservices.ENODOJobCompletionServices#getRepresentation");
    }

    @Override
    public List<Release> releases() {
        return List.of(Release.of("0.1.1", "2026-12-10", "Corrige o pedido ao conversor: as configurações da peça "
                        + "não entravam no job (lista vazia), e todo job falhava na hora sem ninguém converter. Família "
                        + "sem configurações agora não gera job."),
                Release.of("0.1.0", "2026-12-07", "Primeira versão: acha as peças SOLIDWORKS sem linkable ou "
                + "com o linkable desatualizado (StreamDescriptors do 3DShape) e pede a geração ao conversor pelo "
                + "mesmo caminho do botão Gerar, uma família CAD por vez e sem afogar a fila. Lista de pendências e "
                + "totais na página do plugin no Portal (Plugins 3DX > Visualização 3D, aba Pendências); "
                + "conferência do resultado com aviso de falha."));
    }

    @Override
    public void start() {
        timer = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "triel-linkable-refresh");
            t.setDaemon(true);
            return t;
        });
        timer.scheduleWithFixedDelay(this::tick, 3, 1, TimeUnit.MINUTES);
    }

    @Override
    public void stop() {
        if (timer != null) timer.shutdownNow();
    }

    // ------------------------------------------------------------------ ciclo

    private void tick() {
        try {
            PluginConfig.Settings cfg = PluginConfig.of(KEY);
            if (cfg.off()) return;
            long now = System.currentTimeMillis();
            if (now - lastErrorAt < 5 * 60_000L) return; // depois de erro, espera 5 min
            boolean check = now - lastCheckAt >= 5 * 60_000L;
            boolean scan = now - lastScanAt >= Math.max(5, cfg.integer("intervaloMin", 30)) * 60_000L;
            boolean census = LocalDateTime.now().getHour() == cfg.integer("horaVarredura", 2);
            if ((!check && !scan && !census) || !isScanNode()) return;
            String role = cfg.text("papel", ROLE);
            if (check) {
                lastCheckAt = now;
                try {
                    Mx.asSystem(role, ctx -> check(ctx, cfg));
                } catch (Throwable e) { // a conferencia nunca segura a busca
                    warn("conferência dos jobs falhou: " + Core.rootMessage(e));
                }
            }
            if (census && Pendencias.hoursSinceCensus() >= 20) {
                Job job = Job.of(KEY, "noturna", cfg.mode);
                job.objectName = "Varredura completa";
                Report rep = JobQueue.startInline(job);
                Mx.asSystem(role, ctx -> fullScan(ctx, rep));
                JobQueue.recordFinished(rep);
            }
            if (!scan) return;
            lastScanAt = now;
            LocalDateTime ate = LocalDateTime.now();
            LocalDateTime de = lastScanStart == null ? ate.minusHours(24) : lastScanStart.minusMinutes(OVERLAP_MIN);
            Mx.asSystem(role, ctx -> scan(ctx, cfg, de, ate));
            lastScanStart = ate;
        } catch (Throwable e) {
            lastErrorAt = System.currentTimeMillis();
            warn("busca do linkable falhou: " + Core.rootMessage(e));
        }
    }

    /** Busca incremental + envio das proximas familias da lista. Vira execucao so quando ha algo a registrar. */
    private void scan(Context ctx, PluginConfig.Settings cfg, LocalDateTime de, LocalDateTime ate) throws Exception {
        Busca.Result r = Busca.period(ctx, de, ate, 20000);
        String periodo = "Últimos " + java.time.Duration.between(de, ate).toMinutes() + " min";
        Pendencias.upsert(r.familias.values());
        int removed = Pendencias.remove(r.familiasOk);
        Core.LOG.info("[TRIEL-{}] {}", KEY, Busca.summary(r, periodo));
        if (firstScan) {
            firstScan = false;
            LinkableEvents.event(KEY, "info", "Primeira busca do nó: " + Busca.summary(r, periodo), null);
        }
        List<Pendencias.Linha> sent = new ArrayList<>();
        String held = dispatch(ctx, cfg, sent);
        if (r.familias.isEmpty() && removed == 0 && sent.isEmpty()) return; // nada a registrar
        Job job = Job.of(KEY, "descoberta", cfg.mode);
        job.objectName = "Busca periódica";
        Report rep = JobQueue.startInline(job);
        for (Pendencias.Linha l : sent) {
            rep.item("familia_enfileirada", true).target(l.familiaPid(), "XCADModelRepReference", l.familiaNome(),
                    l.revisao(), l.titulo()).change(l.situacao(), "na fila do plugin").add();
        }
        rep.summary(Busca.summary(r, periodo) + "; " + removed + " família(s) em dia saíram da lista; " + sent.size()
                + " família(s) enviada(s) para geração" + (held == null ? "" : " (" + held + ")"));
        JobQueue.recordFinished(rep);
    }

    /**
     * Tira da lista as proximas familias e enfileira um trabalho por familia. Respeita a fila do conversor
     * (limiteFila) e nao repete, em 24 h, a mesma familia na mesma versao (em Simulacao isso evita a mesma lista a
     * cada rodada). Devolve o motivo de ter segurado o envio, ou null.
     */
    private String dispatch(Context ctx, PluginConfig.Settings cfg, List<Pendencias.Linha> sent) throws Exception {
        int max = Math.max(0, cfg.integer("maxPorRodada", 20));
        if (max == 0) return "maxPorRodada = 0";
        int queue = Geracao.queueSize(ctx);
        int free = Math.max(0, cfg.integer("limiteFila", 50)) - queue;
        if (free <= 0) return "fila do conversor com " + queue + " job(s) de linkable";
        List<Pendencias.Linha> next = Pendencias.next(Math.min(max, free) * 3, cfg.integer("esperaMin", 60));
        Set<String> recent = triedRecently(next);
        for (Pendencias.Linha l : next) {
            if (sent.size() >= Math.min(max, free)) break;
            String key = dedup(l.familiaPid(), l.md5());
            if (recent.contains(key)) continue;
            Job job = Job.of(KEY, "descoberta", cfg.mode).object(l.familiaPid(), null, "XCADModelRepReference",
                    l.familiaNome(), l.revisao(), l.titulo());
            job.dedupKey = key;
            job.params = Json.createObjectBuilder().add("acao", "familia").add("produto", nz(l.produtoPid()))
                    .add("md5", nz(l.md5())).add("papel", cfg.text("papel", ROLE)).build();
            JobQueue.submit(job);
            sent.add(l);
        }
        return null;
    }

    static String dedup(String familiaPid, String md5) {
        return "lk:" + familiaPid + ":" + (md5 == null ? "" : md5);
    }

    /** chaves (familia + versao) com trabalho deste plugin nas ultimas 24 h. */
    private static Set<String> triedRecently(List<Pendencias.Linha> rows) {
        if (rows.isEmpty() || !Db.configured()) return Collections.emptySet();
        Set<String> res = new HashSet<>();
        List<String> keys = new ArrayList<>();
        for (Pendencias.Linha l : rows) keys.add(dedup(l.familiaPid(), l.md5()));
        String in = String.join(",", Collections.nCopies(keys.size(), "?"));
        try {
            Db.with(c -> {
                try (PreparedStatement st = c.prepareStatement("SELECT [chave_dedup] FROM dbo.portal_3dx_plugins_execucoes "
                        + "WHERE [plugin_chave] = ? AND [ambiente] = ? AND [enfileirado_em] > DATEADD(HOUR, -24, SYSDATETIME()) "
                        + "AND [chave_dedup] IN (" + in + ")")) {
                    int k = 1;
                    st.setString(k++, KEY);
                    st.setString(k++, Core.ambiente());
                    for (String key : keys) st.setString(k++, key);
                    try (ResultSet rs = st.executeQuery()) {
                        while (rs.next()) res.add(rs.getString(1));
                    }
                }
                return null;
            });
        } catch (Exception e) {
            throw new IllegalStateException("banco do Portal indisponível: " + Core.rootMessage(e), e);
        }
        return res;
    }

    /** Varredura completa: base inteira, lista de pendencias refeita e totais no censo. */
    private void fullScan(Context ctx, Report rep) throws Exception {
        rep.touch();
        Busca.Result r = Busca.all(ctx);
        Pendencias.upsert(r.familias.values());
        int removed = Pendencias.removeNotIn(r.familias.keySet());
        Pendencias.census(r);
        String msg = Busca.summary(r, "Varredura completa") + "; " + removed + " família(s) em dia saíram da lista";
        rep.summary(msg);
        Core.LOG.info("[TRIEL-{}] {}", KEY, msg);
    }

    // ------------------------------------------------------------------ conferencia dos jobs

    /** Confere as familias com job no conversor. Vira execucao so quando algum job terminou ou estourou o prazo. */
    private void check(Context ctx, PluginConfig.Settings cfg) throws Exception {
        List<Pendencias.Linha> rows = Pendencias.inQueue();
        if (rows.isEmpty()) return;
        int limitHours = Math.max(1, cfg.integer("prazoConversorHoras", 6));
        Job job = Job.of(KEY, "descoberta", cfg.mode);
        job.objectName = "Conferência dos jobs";
        Report rep = null;
        int ok = 0, bad = 0;
        for (Pendencias.Linha l : rows) {
            String[] st = l.ultimoJob() == null ? null : Geracao.jobStatus(ctx, l.ultimoJob());
            String outcome = null;
            String error = null;
            if (st != null && !"Completed".equalsIgnoreCase(st[0])) {
                if (Long.parseLong(st[4]) < limitHours) continue; // ainda no prazo
                Pendencias.update(l.familiaPid(), "falhou", null, st[1], "O conversor não pegou o job em "
                        + limitHours + " h (executor " + st[2] + "): conferir a SLDSRV", false);
                outcome = "falhou";
                error = "Job " + l.ultimoJob() + " parado há " + st[4] + " h (status " + st[1] + ", executor " + st[2]
                        + "): conferir se o conversor (SLDSRV) está ligado";
            } else {
                Busca.Result now = familyState(ctx, l.familiaPid());
                boolean pending = !now.familias.isEmpty();
                if (!pending) {
                    Pendencias.remove(List.of(l.familiaPid()));
                    outcome = "confirmado";
                } else {
                    String why = st == null ? "o job " + l.ultimoJob() + " não existe mais"
                            : "Failed".equalsIgnoreCase(st[1]) ? "o conversor devolveu falha: "
                            + (st[3].isBlank() ? "(sem mensagem)" : st[3]) + " (executor " + st[2] + ")"
                            : "o job terminou (" + st[1] + ") mas o linkable não apareceu";
                    Pendencias.update(l.familiaPid(), "falhou", null, st == null ? "sumiu" : st[1], why, false);
                    outcome = "falhou";
                    error = why;
                }
            }
            if (rep == null) rep = JobQueue.startInline(job);
            boolean success = "confirmado".equals(outcome);
            if (success) ok++;
            else bad++;
            rep.item(success ? "linkable_confirmado" : "linkable_falhou", success)
                    .target(l.familiaPid(), "XCADModelRepReference", l.familiaNome(), l.revisao(), l.titulo())
                    .change(l.ultimoJob(), success ? "linkable em dia" : "falha").message(error).add();
        }
        if (rep == null) return;
        rep.summary("Conferência: " + ok + " linkable(s) confirmado(s); " + bad + " falha(s)");
        JobQueue.recordFinished(rep);
    }

    /** Situacao atual dos 3DShapes de uma familia (navega familia -> configuracoes -> representacoes). */
    static Busca.Result familyState(Context ctx, String familiaPid) throws Exception {
        String out = Mx.mql(ctx, "print bus $1 select $2 dump $3", familiaPid,
                "from[XCADItem].to.from[VPMRepInstance].to.name", Core.SEP);
        List<String> names = new ArrayList<>();
        for (String n : Core.split(out, -1)) if (n.trim().startsWith("3sh-")) names.add(n.trim());
        return names.isEmpty() ? new Busca.Result() : Busca.shapes(ctx, names);
    }

    // ------------------------------------------------------------------ trabalhos da fila

    @Override
    public void run(Job job, Report rep, PluginConfig.Settings cfg) throws Exception {
        String action = job.param("acao", "");
        String role = cfg.text("papel", ROLE);
        switch (action) {
            case "familia" -> Mx.asSystem(role, ctx -> family(ctx, job, rep, cfg, job.objectPid, false));
            case "gerar" -> Mx.asSystem(role, ctx -> generateByName(ctx, job, rep, cfg));
            case "varredura" -> Mx.asSystem(role, ctx -> sweep(ctx, job, rep));
            default -> rep.ignore("Ação desconhecida: " + (action.isEmpty() ? "(nenhuma)" : action));
        }
    }

    /**
     * Uma familia: confere de novo, pula se ja houver job dela no conversor, espera se a fila do conversor estiver
     * cheia e cria o job (Ativo) ou registra o que pediria (Simulacao). force = pedido manual (gera mesmo em dia).
     */
    private void family(Context ctx, Job job, Report rep, PluginConfig.Settings cfg, String familiaPid, boolean force)
            throws Exception {
        Busca.Result now = familyState(ctx, familiaPid);
        Busca.Familia f = now.familias.get(familiaPid);
        if (f == null && !force) {
            Pendencias.remove(List.of(familiaPid));
            rep.ignore(job.label() + ": linkable já em dia (" + now.total + " configuração(ões) conferida(s))");
            return;
        }
        if (f == null) { // pedido manual de uma familia em dia: gera assim mesmo
            f = new Busca.Familia();
            f.pid = familiaPid;
            f.name = job.objectName;
            f.revision = job.objectRevision;
            f.title = job.objectTitle;
            f.productPid = job.param("produto", "");
        }
        String product = f.productPid == null || f.productPid.isBlank() ? job.param("produto", "") : f.productPid;
        if (product.isBlank()) {
            rep.fail(job.label() + ": família sem produto (configuração) para pedir o job");
            return;
        }
        String pending = Geracao.pendingJob(ctx, f.name, f.revision);
        if (pending != null) {
            if (!cfg.simulate()) Pendencias.queued(f, pending, false);
            rep.item("ja_na_fila", true).target(f.pid, "XCADModelRepReference", f.name, f.revision, f.title)
                    .change(f.shapes.isEmpty() ? "em dia" : f.situacao(), pending)
                    .message("Já existe um job de linkable desta família no conversor").add();
            rep.ignore(job.label() + ": já há job de linkable no conversor (" + pending + ")");
            return;
        }
        int queue = Geracao.queueSize(ctx);
        int limit = Math.max(1, cfg.integer("limiteFila", 50));
        if (!cfg.simulate() && !force && queue >= limit) {
            rep.retryLater(15 * 60, "Fila do conversor com " + queue + " job(s) de linkable (limite " + limit
                    + "); nova tentativa em 15 min");
            return;
        }
        String before = f.shapes.isEmpty() ? "em dia (pedido manual)"
                : f.situacao() + " (" + f.shapes.size() + " configuração(ões))";
        if (cfg.simulate()) {
            Geracao.Plano p = Geracao.plan(ctx, product);
            rep.item("seria_gerado", true).target(f.pid, "XCADModelRepReference", f.name, f.revision, f.title)
                    .change(before, "job seria criado").message("Simulação: " + p.describe()).add();
            rep.summary(job.label() + ": " + before + "; simulação, nenhum job criado (" + p.describe() + ")");
            return;
        }
        Geracao.Plano p = Geracao.create(ctx, product);
        if (p.jobName == null) {
            String why = "A Dassault não criou o job (status " + p.status + "; " + p.describe() + ")";
            Pendencias.upsert(f.shapes.isEmpty() ? List.of() : List.of(f));
            Pendencias.update(f.pid, "falhou", null, p.status, why, true);
            rep.item("linkable_falhou", false).target(f.pid, "XCADModelRepReference", f.name, f.revision, f.title)
                    .change(before, null).message(why).add();
            rep.fail(job.label() + ": " + why);
            return;
        }
        Pendencias.queued(f, p.jobName, true);
        rep.item("job_criado", true).target(f.pid, "XCADModelRepReference", f.name, f.revision, f.title)
                .change(before, p.jobName).message(p.describe()).add();
        rep.summary(job.label() + ": job " + p.jobName + " criado no conversor (" + before + ")");
    }

    /**
     * Acao manual {"acao":"gerar","nome":...}: aceita o nome do produto (prd-...), da familia CAD (xcadmodel-...),
     * do 3DShape (3sh-...) ou o titulo (ex.: 84368). Gera mesmo que o linkable esteja em dia.
     */
    private void generateByName(Context ctx, Job job, Report rep, PluginConfig.Settings cfg) throws Exception {
        String name = job.param("nome", job.objectName == null ? "" : job.objectName).trim();
        if (name.isEmpty()) {
            rep.fail("Informe o nome da peça");
            return;
        }
        String[] fam = resolveFamily(ctx, name);
        if (fam == null) {
            rep.fail("Peça " + name + " não encontrada (prd-, xcadmodel-, 3sh- ou título de uma peça SOLIDWORKS)");
            return;
        }
        job.object(fam[0], fam[1], "XCADModelRepReference", fam[2], fam[3], fam[4]);
        job.params = Json.createObjectBuilder(job.params).add("produto", fam[5]).build();
        family(ctx, job, rep, cfg, fam[0], true);
    }

    /** [physicalid, id, nome, revisao, titulo, produto] da familia CAD (ultima versao) que contem a peca, ou null. */
    private static String[] resolveFamily(Context ctx, String name) throws Exception {
        String prod = "to[XCADItem].from";
        String[] tries = {
                // familia CAD pelo nome
                Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 select $5 $6 $7 $8 $9 dump $10", "XCADModelRepReference",
                        name, "*", "attribute[PLMReference.V_isLastVersion] == TRUE", "physicalid", "id",
                        "attribute[PLMEntity.V_Name]", "from[XCADItem].to.physicalid", "current", Core.SEP),
                // produto pelo nome
                Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 select $5 $6 $7 $8 $9 $10 dump $11", "VPMReference", name,
                        "*", "attribute[PLMReference.V_isLastVersion] == TRUE", prod + ".physicalid", prod + ".id",
                        prod + ".attribute[PLMEntity.V_Name]", "physicalid", prod + ".name", prod + ".revision", Core.SEP),
                // titulo (V_Name) da familia
                Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 limit $5 select $6 $7 $8 $9 $10 dump $11",
                        "XCADModelRepReference", "*", "*", "attribute[PLMEntity.V_Name] == '" + name.replace("'", "")
                                + "' && attribute[PLMReference.V_isLastVersion] == TRUE", "5", "physicalid", "id",
                        "attribute[PLMEntity.V_Name]", "from[XCADItem].to.physicalid", "current", Core.SEP)};
        for (int i = 0; i < tries.length; i++) {
            for (String line : Core.lines(tries[i])) {
                String[] f = line.split(java.util.regex.Pattern.quote(Core.SEP), -1);
                if (i == 1 && f.length >= 9 && !f[3].isEmpty()) {
                    return new String[] {f[3], f[4], f[7], f[8], f[5], f[6]};
                }
                if (i != 1 && f.length >= 7 && !f[3].isEmpty()) {
                    return new String[] {f[3], f[4], f[1], f[2], f[5], f[6]};
                }
            }
        }
        if (name.startsWith("3sh-")) { // 3DShape: sobe para o produto
            String out = Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 select $5 dump $6", "3DShape", name, "*",
                    "attribute[PLMReference.V_isLastVersion] == TRUE", "to[VPMRepInstance].from.name", Core.SEP);
            for (String line : Core.lines(out)) {
                String[] f = line.split(java.util.regex.Pattern.quote(Core.SEP), -1);
                if (f.length >= 4 && !f[3].isEmpty()) return resolveFamily(ctx, f[3]);
            }
        }
        return null;
    }

    /**
     * Acao manual {"acao":"varredura"} (base inteira: lista refeita e totais no censo) ou
     * {"acao":"varredura","de":"AAAA-MM-DD","ate":"AAAA-MM-DD"} (so as pecas alteradas no periodo, dia a dia).
     * Nao cria job: as familias entram na lista e o envio as manda ao conversor aos poucos.
     */
    private void sweep(Context ctx, Job job, Report rep) throws Exception {
        String de = job.param("de", "");
        String ate = job.param("ate", "");
        if (de.isBlank() || ate.isBlank()) {
            fullScan(ctx, rep);
            return;
        }
        LocalDate d0 = LocalDate.parse(de);
        LocalDate d1 = LocalDate.parse(ate);
        if (d1.isBefore(d0)) {
            rep.fail("Período inválido: " + d0 + " a " + d1);
            return;
        }
        Busca.Result tot = new Busca.Result();
        int removed = 0;
        for (LocalDate d = d0; !d.isAfter(d1); d = d.plusDays(1)) {
            rep.touch();
            Busca.Result r = Busca.period(ctx, d.atStartOfDay(), d.plusDays(1).atStartOfDay(), 20000);
            Pendencias.upsert(r.familias.values());
            removed += Pendencias.remove(r.familiasOk);
            tot.total += r.total;
            tot.ok += r.ok;
            tot.sem += r.sem;
            tot.defasados += r.defasados;
            tot.ignorados += r.ignorados;
            tot.familias.putAll(r.familias);
            tot.ms += r.ms;
        }
        rep.summary(Busca.summary(tot, "Varredura " + d0 + " a " + d1) + "; " + removed
                + " família(s) em dia saíram da lista");
    }

    // ------------------------------------------------------------------ apoio

    /** Com dois nos, so o primeiro (por nome) entre os que deram sinal nos ultimos 3 min busca e confere. */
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
            return true;
        }
    }

    private static void warn(String msg) {
        Core.LOG.warn("[TRIEL-{}] {}", KEY, msg);
        LinkableEvents.event(KEY, "aviso", msg, null);
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
