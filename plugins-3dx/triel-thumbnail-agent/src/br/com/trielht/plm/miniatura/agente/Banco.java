package br.com.trielht.plm.miniatura.agente;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;

/**
 * Acesso ao banco do Portal, nas mesmas tabelas e colunas que o nucleo dos plugins do 3DSpace usa
 * (portal_3dx_plugins_ambientes, _execucoes, _itens, _eventos, _nos, _versoes). Uma conexao, reaberta quando cai.
 */
final class Banco {

    /** Um trabalho da fila (foto do item na hora da busca). */
    record Trabalho(String id, String trigger, String params, String pid, String name, String revision, String title,
                    int attempts) {

        String label() {
            return name + " " + revision + (title == null || title.isEmpty() ? "" : " '" + title + "'");
        }
    }

    /** Resultado de um item, para fechar a execucao. */
    record Resultado(boolean ok, String acao, String mensagem, String resumo) {
    }

    private final Config cfg;
    private Connection conn;

    Banco(Config cfg) {
        this.cfg = cfg;
    }

    private Connection c() throws SQLException {
        if (conn != null) {
            try {
                if (conn.isValid(3)) return conn;
            } catch (SQLException ignored) {
                // reabre abaixo
            }
            close();
        }
        Properties p = new Properties();
        p.setProperty("user", cfg.local.getProperty("db.usuario", "").trim());
        p.setProperty("password", cfg.local.getProperty("db.senha", ""));
        p.setProperty("loginTimeout", "5");
        p.setProperty("applicationName", "triel-thumbnail-agent " + cfg.node());
        conn = DriverManager.getConnection(cfg.local.getProperty("db.url", "").trim(), p);
        return conn;
    }

    void close() {
        try {
            if (conn != null) conn.close();
        } catch (SQLException ignored) {
            // nada
        }
        conn = null;
    }

    // ------------------------------------------------------------------ configuracao

    void refreshConfig() throws SQLException {
        try (PreparedStatement st = c().prepareStatement("SELECT [modo], [parametros] FROM dbo.portal_3dx_plugins_ambientes "
                + "WHERE [plugin_chave] = ? AND [ambiente] = ?")) {
            st.setString(1, Config.KEY);
            st.setString(2, cfg.ambiente());
            try (ResultSet rs = st.executeQuery()) {
                if (rs.next()) {
                    String old = cfg.mode;
                    cfg.mode = rs.getString(1);
                    cfg.params = Config.parseFlat(rs.getString(2));
                    if (!cfg.mode.equals(old)) Log.info("Modo: " + old + " -> " + cfg.mode);
                } else {
                    cfg.mode = "DESLIGADO";
                }
                cfg.refreshedAt = System.currentTimeMillis();
            }
        }
    }

    // ------------------------------------------------------------------ fila

    /** Pega ate n trabalhos: os da busca periodica antes dos da carga antiga; READPAST evita disputa. */
    List<Trabalho> claim(int n) throws SQLException {
        String sql = ";WITH proximos AS (SELECT TOP (?) * FROM dbo.portal_3dx_plugins_execucoes WITH (ROWLOCK, READPAST, UPDLOCK) "
                + "WHERE [status] = 'pendente' AND [ambiente] = ? AND [plugin_chave] = ? "
                + "AND ([executar_apos] IS NULL OR [executar_apos] <= SYSDATETIME()) "
                + "ORDER BY CASE [gatilho] WHEN 'carga_antiga' THEN 1 ELSE 0 END, [enfileirado_em]) "
                + "UPDATE proximos SET [status] = 'processando', [no] = ?, [modo] = ?, [iniciado_em] = SYSDATETIME(), "
                + "[ultimo_contato] = SYSDATETIME(), [tentativas] = [tentativas] + 1 "
                + "OUTPUT inserted.[id], inserted.[gatilho], inserted.[parametros], inserted.[objeto_physicalid], "
                + "inserted.[objeto_nome], inserted.[objeto_revisao], inserted.[objeto_titulo], inserted.[tentativas]";
        List<Trabalho> out = new ArrayList<>();
        try (PreparedStatement st = c().prepareStatement(sql)) {
            st.setInt(1, Math.max(1, n));
            st.setString(2, cfg.ambiente());
            st.setString(3, Config.KEY);
            st.setString(4, cfg.node());
            st.setString(5, cfg.mode);
            try (ResultSet rs = st.executeQuery()) {
                while (rs.next()) {
                    out.add(new Trabalho(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                            rs.getString(5), rs.getString(6), rs.getString(7), rs.getInt(8)));
                }
            }
        }
        return out;
    }

    /** Sinal de vida dos trabalhos em andamento (o lote pode levar varios minutos). */
    void touch(List<Trabalho> jobs) throws SQLException {
        try (PreparedStatement st = c().prepareStatement("UPDATE dbo.portal_3dx_plugins_execucoes SET [ultimo_contato] = "
                + "SYSDATETIME() WHERE [id] = ? AND [status] = 'processando'")) {
            for (Trabalho j : jobs) {
                st.setString(1, j.id());
                st.addBatch();
            }
            st.executeBatch();
        }
    }

    /** Fecha a execucao (status concluida|falha|ignorada) com um item. */
    void finish(Trabalho j, String status, Resultado r, String erro) throws SQLException {
        Connection c = c();
        boolean auto = c.getAutoCommit();
        c.setAutoCommit(false);
        try {
            try (PreparedStatement st = c.prepareStatement("UPDATE dbo.portal_3dx_plugins_execucoes SET [status] = ?, "
                    + "[ultimo_contato] = SYSDATETIME(), [finalizado_em] = SYSDATETIME(), "
                    + "[duracao_ms] = DATEDIFF(MILLISECOND, [iniciado_em], SYSDATETIME()), [total_itens] = 1, "
                    + "[total_ok] = ?, [total_falhas] = ?, [resumo] = ?, [erro] = ? WHERE [id] = ?")) {
                st.setString(1, status);
                st.setInt(2, r.ok() ? 1 : 0);
                st.setInt(3, r.ok() ? 0 : 1);
                st.setString(4, cut(r.resumo(), 1000));
                st.setString(5, cut(erro, 4000));
                st.setString(6, j.id());
                st.executeUpdate();
            }
            try (PreparedStatement st = c.prepareStatement("INSERT INTO dbo.portal_3dx_plugins_itens ([execucao_id], [ordem], "
                    + "[sucesso], [acao], [alvo_physicalid], [alvo_tipo], [alvo_nome], [alvo_revisao], [alvo_titulo], "
                    + "[mensagem]) VALUES (?, 1, ?, ?, ?, 'VPMReference', ?, ?, ?, ?)")) {
                st.setString(1, j.id());
                st.setBoolean(2, r.ok());
                st.setString(3, r.acao());
                st.setString(4, j.pid());
                st.setString(5, cut(j.name(), 200));
                st.setString(6, cut(j.revision(), 20));
                st.setString(7, cut(j.title(), 300));
                st.setString(8, cut(r.mensagem(), 2000));
                st.executeUpdate();
            }
            c.commit();
        } catch (SQLException e) {
            c.rollback();
            throw e;
        } finally {
            c.setAutoCommit(auto);
        }
    }

    /**
     * Falha do ambiente (licenca, conexao), nao do item: volta para a fila daqui a delayMin sem gastar a tentativa.
     */
    void requeueKeepAttempt(Trabalho j, String erro, int delayMin) throws SQLException {
        try (PreparedStatement st = c().prepareStatement("UPDATE dbo.portal_3dx_plugins_execucoes SET [status] = 'pendente', "
                + "[tentativas] = CASE WHEN [tentativas] > 0 THEN [tentativas] - 1 ELSE 0 END, "
                + "[executar_apos] = DATEADD(MINUTE, ?, SYSDATETIME()), [ultimo_contato] = SYSDATETIME(), [erro] = ? "
                + "WHERE [id] = ? AND [status] = 'processando'")) {
            st.setInt(1, delayMin);
            st.setString(2, cut(erro, 4000));
            st.setString(3, j.id());
            st.executeUpdate();
        }
    }

    /** Lote que nao terminou: volta para a fila daqui a delayMin (ate maxTentativas; depois vira falha). */
    void requeue(Trabalho j, String erro, int maxTentativas, int delayMin) throws SQLException {
        try (PreparedStatement st = c().prepareStatement("UPDATE dbo.portal_3dx_plugins_execucoes SET "
                + "[status] = CASE WHEN [tentativas] >= ? THEN 'falha' ELSE 'pendente' END, "
                + "[executar_apos] = DATEADD(MINUTE, ?, SYSDATETIME()), [ultimo_contato] = SYSDATETIME(), "
                + "[finalizado_em] = CASE WHEN [tentativas] >= ? THEN SYSDATETIME() END, "
                + "[resumo] = CASE WHEN [tentativas] >= ? THEN ? ELSE [resumo] END, [erro] = ? "
                + "WHERE [id] = ? AND [status] = 'processando'")) {
            String fim = "Falhou em " + maxTentativas + " tentativas";
            st.setInt(1, maxTentativas);
            st.setInt(2, delayMin);
            st.setInt(3, maxTentativas);
            st.setInt(4, maxTentativas);
            st.setString(5, fim);
            st.setString(6, cut(erro, 4000));
            st.setString(7, j.id());
            st.executeUpdate();
        }
    }

    /**
     * Na subida: os 'processando' deste agente voltam para a fila (ele parou no meio). Sempre: os de qualquer
     * agente sem sinal ha mais de semSinalMin tambem voltam (ate 3 tentativas).
     */
    int recoverOrphans(boolean boot, int semSinalMin) throws SQLException {
        try (PreparedStatement st = c().prepareStatement("UPDATE dbo.portal_3dx_plugins_execucoes SET "
                + "[status] = CASE WHEN [tentativas] >= 3 THEN 'falha' ELSE 'pendente' END, "
                + "[finalizado_em] = CASE WHEN [tentativas] >= 3 THEN SYSDATETIME() END, "
                + "[erro] = N'Agente parou no meio do lote (' + ISNULL([no], '?') + ')' "
                + "WHERE [plugin_chave] = ? AND [ambiente] = ? AND [status] = 'processando' AND ("
                + "(? = 1 AND [no] = ?) OR [ultimo_contato] < DATEADD(MINUTE, -?, SYSDATETIME()))")) {
            st.setString(1, Config.KEY);
            st.setString(2, cfg.ambiente());
            st.setInt(3, boot ? 1 : 0);
            st.setString(4, cfg.node());
            st.setInt(5, semSinalMin);
            return st.executeUpdate();
        }
    }

    int pending() throws SQLException {
        try (PreparedStatement st = c().prepareStatement("SELECT COUNT(*) FROM dbo.portal_3dx_plugins_execucoes "
                + "WHERE [plugin_chave] = ? AND [ambiente] = ? AND [status] = 'pendente'")) {
            st.setString(1, Config.KEY);
            st.setString(2, cfg.ambiente());
            try (ResultSet rs = st.executeQuery()) {
                return rs.next() ? rs.getInt(1) : 0;
            }
        }
    }

    // ------------------------------------------------------------------ eventos, saude, versoes

    void event(String level, String msg, String detail, String execId) {
        try (PreparedStatement st = c().prepareStatement("INSERT INTO dbo.portal_3dx_plugins_eventos ([plugin_chave], [no], "
                + "[nivel], [mensagem], [detalhe], [execucao_id], [criado_em], [ambiente]) "
                + "VALUES (?, ?, ?, ?, ?, ?, SYSDATETIME(), ?)")) {
            st.setString(1, Config.KEY);
            st.setString(2, cut(cfg.node(), 200));
            st.setString(3, level);
            st.setString(4, cut(msg, 1000));
            st.setString(5, cut(detail, 4000));
            st.setString(6, execId);
            st.setString(7, cfg.ambiente());
            st.executeUpdate();
        } catch (SQLException e) {
            Log.warn("Evento nao registrado (" + e.getMessage() + "): " + msg);
        }
    }

    void heartbeat(String version, String md5, LocalDateTime started, String[] selfTest, int pending, String lastError,
                   LocalDateTime lastErrorAt) throws SQLException {
        try (PreparedStatement st = c().prepareStatement("MERGE dbo.portal_3dx_plugins_nos AS d "
                + "USING (SELECT ? AS [plugin_chave], ? AS [no]) AS o "
                + "ON d.[plugin_chave] = o.[plugin_chave] AND d.[no] = o.[no] "
                + "WHEN MATCHED THEN UPDATE SET [ambiente] = ?, [versao] = ?, [jar_md5] = ?, [core_versao] = ?, [modo_em_uso] = ?, "
                + "[autoteste] = ?, [autoteste_detalhe] = ?, [iniciado_em] = ?, [ultimo_contato] = SYSDATETIME(), "
                + "[fila_pendente] = ?, [ultimo_erro] = COALESCE(?, d.[ultimo_erro]), "
                + "[ultimo_erro_em] = COALESCE(?, d.[ultimo_erro_em]) "
                + "WHEN NOT MATCHED THEN INSERT ([plugin_chave], [no], [ambiente], [versao], [jar_md5], [core_versao], "
                + "[modo_em_uso], [autoteste], [autoteste_detalhe], [iniciado_em], [ultimo_contato], [fila_pendente], "
                + "[ultimo_erro], [ultimo_erro_em]) VALUES (o.[plugin_chave], o.[no], ?, ?, ?, ?, ?, ?, ?, ?, SYSDATETIME(), ?, ?, ?);")) {
            int i = 1;
            st.setString(i++, Config.KEY);
            st.setString(i++, cut(cfg.node(), 200));
            for (int pass = 0; pass < 2; pass++) {
                st.setString(i++, cfg.ambiente());
                st.setString(i++, version);
                st.setString(i++, md5);
                st.setString(i++, "agente");
                st.setString(i++, cfg.mode);
                st.setString(i++, selfTest[0]);
                st.setString(i++, cut(selfTest[1], 2000));
                st.setTimestamp(i++, Timestamp.valueOf(started));
                st.setInt(i++, pending);
                st.setString(i++, cut(lastError, 4000));
                st.setTimestamp(i++, lastErrorAt == null ? null : Timestamp.valueOf(lastErrorAt));
            }
            st.executeUpdate();
        }
    }

    void registerRelease(String version, String date, String notes) throws SQLException {
        try (PreparedStatement st = c().prepareStatement("INSERT INTO dbo.portal_3dx_plugins_versoes ([componente], [versao], "
                + "[lancada_em], [notas], [registrado_no], [registrado_ambiente]) SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS "
                + "(SELECT 1 FROM dbo.portal_3dx_plugins_versoes WHERE [componente] = ? AND [versao] = ?)")) {
            st.setString(1, Config.KEY);
            st.setString(2, version);
            st.setDate(3, java.sql.Date.valueOf(date));
            st.setString(4, cut(notes, 2000));
            st.setString(5, cut(cfg.node(), 200));
            st.setString(6, cfg.ambiente());
            st.setString(7, Config.KEY);
            st.setString(8, version);
            st.executeUpdate();
        }
    }

    static String cut(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
