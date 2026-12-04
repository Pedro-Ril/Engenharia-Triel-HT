package br.com.trielht.plm.lifecycle;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Db;
import br.com.trielht.plm.core.Job;
import br.com.trielht.plm.core.JobQueue;
import br.com.trielht.plm.core.Mx;
import br.com.trielht.plm.core.PluginConfig;
import br.com.trielht.plm.core.Report;

import jakarta.json.Json;

import matrix.db.Context;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Vigia de duplicidade do replace-revision (so leitura no 3DX).
 *
 * Assinatura do defeito de 04/12/2026 (311033, 220444): depois da troca automatica, o SOLIDWORKS de quem estava com
 * o conjunto aberto salva e o conector cria outra instancia do mesmo componente, na MESMA posicao da que o plugin
 * criou. A vigia pega os conjuntos que o plugin atualizou (registro do Portal) e procura, entre as instancias da peca
 * trocada, duas ou mais com a mesma matriz de posicao (V_matrix_1..12, arredondada a 1e-6).
 *
 * Cada duplicidade (conjunto + conjunto de instancias) vira um item "duplicidade_encontrada" (falha: aviso por e-mail)
 * uma vez so; nas rodadas seguintes conta como ja avisada. Rodada sem nada novo fica "ignorada" (nao polui a lista).
 * Na acao manual do Portal as ja avisadas tambem aparecem, como "duplicidade_ja_avisada".
 */
final class DuplicateWatch {

    private DuplicateWatch() {
    }

    private static final String KEY = ReplaceRevisionModule.KEY;
    static final String FOUND = "duplicidade_encontrada";
    static final String KNOWN = "duplicidade_ja_avisada";
    private static final String TRIGGER = "vigia";
    private static final int MATRIX = 12;
    /** posicao (m) e rotacao arredondadas a 1e-6 */
    private static final double SCALE = 1e6;
    private static final DateTimeFormatter HOUR = DateTimeFormatter.ofPattern("dd/MM HH:mm", Locale.ROOT);

    /** Um conjunto atualizado pelo plugin e as pecas (familias, em maiusculas) que foram trocadas nele. */
    private static final class Watched {
        String parentPid;
        final Set<String> families = new TreeSet<>();
    }

    // ------------------------------------------------------------------ agenda

    static ScheduledExecutorService schedule() {
        ScheduledExecutorService s = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "triel-replace-revision-vigia");
            t.setDaemon(true);
            return t;
        });
        s.scheduleWithFixedDelay(DuplicateWatch::tick, 3, 5, TimeUnit.MINUTES);
        return s;
    }

    /** Os dois nos agendam: so enfileira se ninguem enfileirou neste intervalo (a chave de dedup cobre a corrida). */
    private static void tick() {
        try {
            PluginConfig.Settings cfg = PluginConfig.of(KEY);
            if (cfg.off() || !cfg.flag("vigiaAtivo", true)) return;
            String env = Core.ambiente();
            if (env == null || !Db.configured() || Db.recentlyFailed()) return;
            int interval = Math.max(10, cfg.integer("vigiaIntervaloMin", 60));
            Integer minutes = Db.with(c -> {
                try (PreparedStatement st = c.prepareStatement("SELECT DATEDIFF(MINUTE, MAX([enfileirado_em]), SYSDATETIME()) "
                        + "FROM dbo.portal_3dx_plugins_execucoes WHERE [plugin_chave] = ? AND [ambiente] = ? AND [gatilho] = ?")) {
                    st.setString(1, KEY);
                    st.setString(2, env);
                    st.setString(3, TRIGGER);
                    try (ResultSet rs = st.executeQuery()) {
                        if (!rs.next()) return null;
                        int m = rs.getInt(1);
                        return rs.wasNull() ? null : m;
                    }
                }
            });
            if (minutes != null && minutes < interval) return;
            Job job = Job.of(KEY, TRIGGER, cfg.mode);
            job.dedupKey = "rr:vigia";
            job.objectName = "Vigia de duplicidade";
            job.params = Json.createObjectBuilder().add("acao", ReplaceRevisionModule.ACAO_VIGIA).build();
            JobQueue.submit(job);
        } catch (Exception e) {
            Core.LOG.warn("[TRIEL-{}] Vigia de duplicidade: {}", KEY, Core.rootMessage(e));
        }
    }

    // ------------------------------------------------------------------ trabalho

    static void run(Job job, Report rep, PluginConfig.Settings cfg, String role) throws Exception {
        boolean manual = "manual".equals(job.trigger);
        int days = (int) Math.max(1, Math.min(400, job.paramLong("dias", cfg.integer("vigiaDias", 30))));
        String env = job.ambiente != null ? job.ambiente : Core.ambiente();
        List<Watched> list = Db.with(c -> load(c, env, days));
        if (list.isEmpty()) {
            rep.ignore("Vigia: nenhum conjunto atualizado pelo plugin nos últimos " + days + " dia(s)");
            return;
        }
        // conferidos | novas | ja avisadas | nao encontrados
        int[] n = new int[4];
        Mx.asSystem(role, ctx -> {
            int i = 0;
            for (Watched w : list) {
                if (++i % 25 == 0) rep.touch();
                check(ctx, w, env, manual, rep, n);
            }
        });
        String summary = "Vigia (últimos " + days + " dia(s)): " + n[0] + " conjunto(s) conferido(s); " + n[1]
                + " duplicidade(s) nova(s); " + n[2] + " já avisada(s)"
                + (n[3] > 0 ? "; " + n[3] + " conjunto(s) não encontrado(s) no 3DX" : "");
        if (n[1] == 0 && !manual) rep.ignore(summary);
        else rep.summary(summary);
    }

    /** Conjuntos atualizados pelo plugin (modo ATIVO) no ambiente, nos ultimos dias, com as pecas trocadas. */
    private static List<Watched> load(java.sql.Connection c, String env, int days) throws SQLException {
        Map<String, Watched> map = new LinkedHashMap<>();
        try (PreparedStatement st = c.prepareStatement("SELECT i.[alvo_physicalid], e.[objeto_nome] "
                + "FROM dbo.portal_3dx_plugins_execucoes e JOIN dbo.portal_3dx_plugins_itens i ON i.[execucao_id] = e.[id] "
                + "WHERE e.[plugin_chave] = ? AND e.[ambiente] = ? AND e.[modo] = 'ATIVO' AND i.[acao] = 'instancia_substituida' "
                + "AND i.[alvo_physicalid] IS NOT NULL AND e.[objeto_nome] IS NOT NULL "
                + "AND e.[finalizado_em] >= DATEADD(DAY, -?, SYSDATETIME()) "
                + "GROUP BY i.[alvo_physicalid], e.[objeto_nome] ORDER BY MAX(e.[finalizado_em]) DESC")) {
            st.setString(1, KEY);
            st.setString(2, env);
            st.setInt(3, days);
            try (ResultSet rs = st.executeQuery()) {
                while (rs.next()) {
                    String pid = rs.getString(1).trim();
                    Watched w = map.computeIfAbsent(pid, k -> {
                        Watched x = new Watched();
                        x.parentPid = k;
                        return x;
                    });
                    w.families.add(rs.getString(2).trim().toUpperCase(Locale.ROOT));
                }
            }
        }
        return new ArrayList<>(map.values());
    }

    private static void check(Context ctx, Watched w, String env, boolean manual, Report rep, int[] n) throws Exception {
        // ordem: id | type | name | revision | current | owner | titulo
        String[] o;
        try {
            o = Core.split(Mx.mql(ctx, "print bus $1 select $2 $3 $4 $5 $6 $7 $8 dump $9", w.parentPid, "id", "type",
                    "name", "revision", "current", "owner", "attribute[PLMEntity.V_Name]", Core.SEP), 7);
        } catch (Exception e) {
            n[3]++; // apagado depois da troca
            return;
        }
        if (o.length < 6) {
            n[3]++;
            return;
        }
        n[0]++;
        String title = o.length > 6 ? o[6] : null;

        // instancias: nivel|rel|dir|type|name|rev| (rel) physicalid | originated | V_matrix_1..12
        List<String> args = new ArrayList<>(List.of(o[0], "VPMInstance", "physicalid", "originated"));
        for (int i = 1; i <= MATRIX; i++) args.add("attribute[LPAbstractInstance.V_matrix_" + i + "]");
        StringBuilder cmd = new StringBuilder("expand bus $1 from relationship $2 select rel");
        for (int i = 3; i <= args.size(); i++) cmd.append(" $").append(i);
        args.add(Core.SEP);
        cmd.append(" dump $").append(args.size());
        int fields = 8 + MATRIX;

        Map<String, List<String[]>> byPosition = new LinkedHashMap<>();
        for (String line : Core.lines(Mx.mql(ctx, cmd.toString(), args.toArray(new String[0])))) {
            String[] f = Core.split(line, fields);
            if (f.length < fields || !w.families.contains(f[4].trim().toUpperCase(Locale.ROOT))) continue;
            StringBuilder key = new StringBuilder(f[4].trim().toUpperCase(Locale.ROOT));
            for (int i = 8; i < fields; i++) key.append('|').append(round(f[i]));
            byPosition.computeIfAbsent(key.toString(), k -> new ArrayList<>()).add(f);
        }

        for (List<String[]> group : byPosition.values()) {
            if (group.size() < 2) continue;
            TreeSet<String> ids = new TreeSet<>();
            TreeSet<String> revs = new TreeSet<>();
            List<String> created = new ArrayList<>();
            for (String[] f : group) {
                ids.add(f[6].trim());
                revs.add(f[5].trim());
                LocalDateTime when = ReplaceRevisionModule.parseMqlDate(f[7]);
                created.add(when == null ? f[7].trim() : when.format(HOUR));
            }
            String part = group.get(0)[4].trim();
            String idsText = Core.cut(String.join(",", ids), 1000);
            String before = part + " rev " + String.join(", ", revs) + ": " + group.size() + " instâncias na mesma posição";
            boolean known = alreadyReported(env, w.parentPid, idsText);
            if (known) {
                n[2]++;
                if (!manual) continue;
                rep.item(KNOWN, true).target(w.parentPid, o[1], o[2], o[3], title).state(o[4], o[5])
                        .change(before, idsText).message("Duplicidade já avisada antes e ainda presente no conjunto.").add();
                continue;
            }
            n[1]++;
            rep.item(FOUND, false).target(w.parentPid, o[1], o[2], o[3], title).state(o[4], o[5])
                    .change(before, idsText)
                    .message("O componente " + part + " aparece " + group.size() + " vezes na mesma posição (instâncias "
                            + "criadas em " + String.join(", ", created) + "). Provável salvamento do SOLIDWORKS com a "
                            + "sessão aberta antes da troca automática de revisão. Abra o conjunto atualizado pelo "
                            + "3DEXPERIENCE, apague as instâncias a mais, salve e confira a estrutura.").add();
        }
    }

    private static String round(String value) {
        try {
            return Long.toString(Math.round(Double.parseDouble(value.trim()) * SCALE));
        } catch (RuntimeException e) {
            return value.trim();
        }
    }

    private static boolean alreadyReported(String env, String parentPid, String ids) throws SQLException {
        return Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement("SELECT TOP (1) 1 FROM dbo.portal_3dx_plugins_itens i "
                    + "JOIN dbo.portal_3dx_plugins_execucoes e ON e.[id] = i.[execucao_id] "
                    + "WHERE e.[plugin_chave] = ? AND e.[ambiente] = ? AND i.[acao] = ? AND i.[alvo_physicalid] = ? "
                    + "AND i.[valor_depois] = ?")) {
                st.setString(1, KEY);
                st.setString(2, env);
                st.setString(3, FOUND);
                st.setString(4, parentPid);
                st.setString(5, ids);
                try (ResultSet rs = st.executeQuery()) {
                    return rs.next();
                }
            }
        });
    }
}
