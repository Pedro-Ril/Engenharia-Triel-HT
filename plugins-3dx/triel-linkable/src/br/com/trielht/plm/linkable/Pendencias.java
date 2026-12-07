package br.com.trielht.plm.linkable;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Db;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * Lista de pendencias do Portal (dbo.portal_3dx_linkable_pendencias, migracao 0190): uma linha por ambiente e
 * familia CAD com linkable faltando/defasado ('sem'/'defasado'), com job no conversor ('na_fila') ou que falhou
 * ('falhou'). A linha sai quando o linkable e confirmado. E o "estoque" de onde a busca tira, a cada rodada, as
 * familias para pedir ao conversor (sem afogar a fila dele).
 */
final class Pendencias {

    /** Uma linha da lista. */
    record Linha(String familiaPid, String familiaNome, String revisao, String titulo, String produtoPid,
                 String situacao, String md5, int tentativas, String ultimoJob, String ultimoJobEm) {
    }

    private Pendencias() {
    }

    /**
     * Registra (ou atualiza) as familias pendentes achadas pela busca. Familia ja na fila ou com falha so volta para
     * 'sem'/'defasado' se a peca foi salva de novo (md5 diferente): a mesma versao nao e pedida duas vezes sozinha.
     */
    static void upsert(Collection<Busca.Familia> familias) throws Exception {
        if (familias.isEmpty() || !Db.configured()) return;
        String env = Core.ambiente();
        Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement(
                    "MERGE dbo.portal_3dx_linkable_pendencias WITH (HOLDLOCK) AS t "
                            + "USING (SELECT ? AS ambiente, ? AS familia_physicalid) AS s "
                            + "ON t.[ambiente] = s.ambiente AND t.[familia_physicalid] = s.familia_physicalid "
                            + "WHEN MATCHED THEN UPDATE SET [familia_nome] = ?, [revisao] = ?, [titulo] = ?, "
                            + "  [produto_physicalid] = ?, [configuracoes] = ?, "
                            + "  [situacao] = CASE WHEN t.[situacao] IN ('na_fila', 'falhou') AND t.[md5_origem] = ? "
                            + "    THEN t.[situacao] ELSE ? END, "
                            + "  [md5_origem] = ?, [atualizado_em] = SYSDATETIME() "
                            + "WHEN NOT MATCHED THEN INSERT ([ambiente], [familia_physicalid], [familia_nome], [revisao], "
                            + "  [titulo], [produto_physicalid], [configuracoes], [situacao], [md5_origem]) "
                            + "  VALUES (s.ambiente, s.familia_physicalid, ?, ?, ?, ?, ?, ?, ?);")) {
                for (Busca.Familia f : familias) {
                    int k = 1;
                    String sit = f.situacao();
                    String md5 = f.md5();
                    st.setString(k++, env);
                    st.setString(k++, f.pid);
                    st.setString(k++, cut(f.name, 200));
                    st.setString(k++, cut(f.revision, 20));
                    st.setString(k++, cut(f.title, 400));
                    st.setString(k++, f.productPid);
                    st.setInt(k++, f.shapes.size());
                    st.setString(k++, md5);
                    st.setString(k++, sit);
                    st.setString(k++, md5);
                    st.setString(k++, cut(f.name, 200));
                    st.setString(k++, cut(f.revision, 20));
                    st.setString(k++, cut(f.title, 400));
                    st.setString(k++, f.productPid);
                    st.setInt(k++, f.shapes.size());
                    st.setString(k++, sit);
                    st.setString(k++, md5);
                    st.addBatch();
                }
                st.executeBatch();
            }
            return null;
        });
    }

    /** Tira da lista as familias que ficaram em dia. */
    static int remove(Collection<String> familiaPids) throws Exception {
        if (familiaPids.isEmpty() || !Db.configured()) return 0;
        String env = Core.ambiente();
        List<String> all = new ArrayList<>(familiaPids);
        int[] n = {0};
        for (int i = 0; i < all.size(); i += 200) {
            List<String> part = all.subList(i, Math.min(all.size(), i + 200));
            String in = String.join(",", java.util.Collections.nCopies(part.size(), "?"));
            Db.with(c -> {
                try (PreparedStatement st = c.prepareStatement("DELETE FROM dbo.portal_3dx_linkable_pendencias "
                        + "WHERE [ambiente] = ? AND [familia_physicalid] IN (" + in + ")")) {
                    int k = 1;
                    st.setString(k++, env);
                    for (String p : part) st.setString(k++, p);
                    n[0] += st.executeUpdate();
                }
                return null;
            });
        }
        return n[0];
    }

    /**
     * Varredura completa: as familias que estavam 'sem'/'defasado' e nao apareceram como pendentes estao em dia (ou
     * deixaram de existir). As 'na_fila'/'falhou' ficam: quem decide sobre elas e a conferencia.
     */
    static int removeNotIn(Collection<String> pendentes) throws Exception {
        if (!Db.configured()) return 0;
        List<String> current = Db.with(c -> {
            List<String> r = new ArrayList<>();
            try (PreparedStatement st = c.prepareStatement("SELECT [familia_physicalid] FROM "
                    + "dbo.portal_3dx_linkable_pendencias WHERE [ambiente] = ? AND [situacao] IN ('sem', 'defasado')")) {
                st.setString(1, Core.ambiente());
                try (ResultSet rs = st.executeQuery()) {
                    while (rs.next()) r.add(rs.getString(1));
                }
            }
            return r;
        });
        current.removeAll(new java.util.HashSet<>(pendentes));
        return remove(current);
    }

    /** As proximas familias para pedir ao conversor ('sem'/'defasado' mais antigas, paradas ha esperaMin). */
    static List<Linha> next(int max, int esperaMin) throws Exception {
        if (!Db.configured() || max <= 0) return List.of();
        return Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement("SELECT TOP (?) " + COLS + " FROM "
                    + "dbo.portal_3dx_linkable_pendencias WHERE [ambiente] = ? AND [situacao] IN ('sem', 'defasado') "
                    + "AND [atualizado_em] < DATEADD(MINUTE, -?, SYSDATETIME()) ORDER BY [detectado_em]")) {
                st.setInt(1, max);
                st.setString(2, Core.ambiente());
                st.setInt(3, Math.max(0, esperaMin));
                return read(st);
            }
        });
    }

    /** As familias com job no conversor (para a conferencia). */
    static List<Linha> inQueue() throws Exception {
        if (!Db.configured()) return List.of();
        return Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement("SELECT TOP (500) " + COLS + " FROM "
                    + "dbo.portal_3dx_linkable_pendencias WHERE [ambiente] = ? AND [situacao] = 'na_fila' "
                    + "ORDER BY [ultimo_job_em]")) {
                st.setString(1, Core.ambiente());
                return read(st);
            }
        });
    }

    /** Uma familia (acao manual / trabalho). */
    static Linha get(String familiaPid) throws Exception {
        if (!Db.configured()) return null;
        return Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement("SELECT " + COLS + " FROM "
                    + "dbo.portal_3dx_linkable_pendencias WHERE [ambiente] = ? AND [familia_physicalid] = ?")) {
                st.setString(1, Core.ambiente());
                st.setString(2, familiaPid);
                List<Linha> r = read(st);
                return r.isEmpty() ? null : r.get(0);
            }
        });
    }

    /** Job criado no conversor (ou ja existente para a familia). */
    static void queued(Busca.Familia f, String jobName, boolean created) throws Exception {
        upsert(List.of(f));
        update(f.pid, "na_fila", jobName, "Submitted", null, created);
    }

    /** Muda a situacao de uma familia (conferencia). */
    static void update(String familiaPid, String situacao, String jobName, String jobStatus, String error,
                       boolean newAttempt) throws Exception {
        if (!Db.configured()) return;
        Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement("UPDATE dbo.portal_3dx_linkable_pendencias SET "
                    + "[situacao] = ?, [ultimo_job] = COALESCE(?, [ultimo_job]), [ultimo_job_status] = ?, "
                    + "[ultimo_erro] = ?, [tentativas] = [tentativas] + ?, "
                    + "[ultimo_job_em] = CASE WHEN ? = 1 THEN SYSDATETIME() ELSE [ultimo_job_em] END, "
                    + "[atualizado_em] = SYSDATETIME() WHERE [ambiente] = ? AND [familia_physicalid] = ?")) {
                int k = 1;
                st.setString(k++, situacao);
                st.setString(k++, cut(jobName, 200));
                st.setString(k++, cut(jobStatus, 40));
                st.setString(k++, cut(error, 1000));
                st.setInt(k++, newAttempt ? 1 : 0);
                st.setInt(k++, newAttempt ? 1 : 0);
                st.setString(k++, Core.ambiente());
                st.setString(k++, familiaPid);
                st.executeUpdate();
            }
            return null;
        });
    }

    /** Totais de uma varredura completa (portal_3dx_linkable_censo). */
    static void census(Busca.Result r) throws Exception {
        if (!Db.configured()) return;
        Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement("INSERT INTO dbo.portal_3dx_linkable_censo ([ambiente], [no], "
                    + "[duracao_ms], [total], [sem_linkable], [defasados], [familias_pendentes]) VALUES (?, ?, ?, ?, ?, ?, ?)")) {
                st.setString(1, Core.ambiente());
                st.setString(2, cut(Core.node(), 200));
                st.setInt(3, (int) Math.min(Integer.MAX_VALUE, r.ms));
                st.setInt(4, r.total);
                st.setInt(5, r.sem);
                st.setInt(6, r.defasados);
                st.setInt(7, r.familias.size());
                st.executeUpdate();
            }
            return null;
        });
    }

    /** Horas desde a ultima varredura completa deste ambiente (Long.MAX_VALUE = nunca). */
    static long hoursSinceCensus() throws Exception {
        if (!Db.configured()) return 0;
        return Db.with(c -> {
            try (PreparedStatement st = c.prepareStatement("SELECT DATEDIFF(MINUTE, MAX([iniciado_em]), SYSDATETIME()) "
                    + "FROM dbo.portal_3dx_linkable_censo WHERE [ambiente] = ?")) {
                st.setString(1, Core.ambiente());
                try (ResultSet rs = st.executeQuery()) {
                    if (!rs.next()) return Long.MAX_VALUE;
                    long min = rs.getLong(1);
                    return rs.wasNull() ? Long.MAX_VALUE : min / 60;
                }
            }
        });
    }

    private static final String COLS = "[familia_physicalid], [familia_nome], [revisao], [titulo], [produto_physicalid], "
            + "[situacao], [md5_origem], [tentativas], [ultimo_job], CONVERT(varchar(19), [ultimo_job_em], 120)";

    private static List<Linha> read(PreparedStatement st) throws java.sql.SQLException {
        List<Linha> r = new ArrayList<>();
        try (ResultSet rs = st.executeQuery()) {
            while (rs.next()) {
                r.add(new Linha(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                        rs.getString(6), rs.getString(7), rs.getInt(8), rs.getString(9), rs.getString(10)));
            }
        }
        return r;
    }

    private static String cut(String s, int max) {
        return s == null ? null : Core.cut(s, max);
    }
}
