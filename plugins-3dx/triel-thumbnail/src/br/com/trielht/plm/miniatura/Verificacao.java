package br.com.trielht.plm.miniatura;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Db;
import br.com.trielht.plm.core.Mx;

import matrix.db.Context;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;

/**
 * Conferencia das geracoes: o lote da Dassault devolve "Return Code 0" mesmo quando nao desenhou nada (ex.: conjunto
 * sem geometria -- no dev-plm, 3 conjuntos de teste: 0 envios ao FCS). A cada rodada, as execucoes 'concluida' do
 * gerador nas ultimas 24 h (terminadas ha mais de 2 min e ainda sem "conferida" nos parametros) sao conferidas no 3DSpace pela regra
 * da miniatura (PLMDerivedObjRepresentation do item ou do 3DShape):
 * - tem miniatura: ganha o item "miniatura_confirmada";
 * - nao tem: ganha o item "nao_confirmada" e o resumo diz que a miniatura nao apareceu. A execucao continua
 *   'concluida' (0.1.6): o caso tipico e o conjunto sem geometria, legitimo; nao vira falha nem aviso de falha.
 */
final class Verificacao {

    record Pendente(String execId, String pid, String name, String revision, String title) {
    }

    private Verificacao() {
    }

    /** Confere ate 200 geracoes; devolve [confirmadas, nao confirmadas]. */
    static int[] run(Context ctx) throws Exception {
        List<Pendente> list = pending();
        int ok = 0, bad = 0;
        if (list.isEmpty()) return new int[] {0, 0};
        List<Discovery.Item> items = new ArrayList<>();
        for (Pendente p : list) items.add(new Discovery.Item(null, p.pid(), p.name(), p.revision(), null, null,
                p.title(), null, shapes(ctx, p.pid())));
        java.util.Set<String> withThumb = Discovery.withThumbnailOf(ctx, items);
        for (int i = 0; i < list.size(); i++) {
            Discovery.Item it = items.get(i);
            boolean has = withThumb.contains(it.pid()) || it.shapePids().stream().anyMatch(withThumb::contains);
            mark(list.get(i), has);
            if (has) ok++;
            else bad++;
        }
        return new int[] {ok, bad};
    }

    private static List<String> shapes(Context ctx, String pid) {
        List<String> res = new ArrayList<>();
        try {
            for (String line : Core.lines(Mx.mql(ctx, "expand bus $1 from relationship $2 select bus $3 dump $4", pid,
                    "VPMRepInstance", "physicalid", Core.SEP))) {
                String[] f = Core.split(line, 7); // nivel|rel|dir|tipo|nome|rev|physicalid
                if (f.length >= 7 && "3DShape".equals(f[3]) && !f[6].isEmpty()) res.add(f[6]);
            }
        } catch (Exception e) {
            Core.LOG.debug("[TRIEL-{}] 3DShape de {}: {}", ThumbnailDiscoveryModule.KEY, pid, e.getMessage());
        }
        return res;
    }

    private static List<Pendente> pending() throws Exception {
        return Db.with(c -> {
            List<Pendente> l = new ArrayList<>();
            try (PreparedStatement st = c.prepareStatement("SELECT TOP (200) CONVERT(VARCHAR(36), e.[id]), "
                    + "e.[objeto_physicalid], e.[objeto_nome], e.[objeto_revisao], e.[objeto_titulo] "
                    + "FROM dbo.portal_3dx_plugins_execucoes e WHERE e.[plugin_chave] = ? AND e.[ambiente] = ? "
                    + "AND e.[status] = 'concluida' AND e.[objeto_physicalid] IS NOT NULL "
                    + "AND e.[finalizado_em] > DATEADD(HOUR, -24, SYSDATETIME()) "
                    + "AND e.[finalizado_em] < DATEADD(MINUTE, -2, SYSDATETIME()) "
                    + "AND JSON_VALUE(ISNULL(e.[parametros], N'{}'), '$.conferida') IS NULL ORDER BY e.[finalizado_em]")) {
                st.setString(1, Discovery.BUILDER);
                st.setString(2, Core.ambiente());
                try (ResultSet rs = st.executeQuery()) {
                    while (rs.next()) l.add(new Pendente(rs.getString(1), rs.getString(2), rs.getString(3),
                            rs.getString(4), rs.getString(5)));
                }
            }
            return l;
        });
    }

    private static void mark(Pendente p, boolean has) throws Exception {
        Db.with(c -> {
            boolean auto = c.getAutoCommit();
            c.setAutoCommit(false);
            try {
                item(c, p, has);
                // marca de conferida na propria execucao (o login dos plugins nao le portal_3dx_plugins_itens)
                try (PreparedStatement st = c.prepareStatement("UPDATE dbo.portal_3dx_plugins_execucoes SET [parametros] = "
                        + "JSON_MODIFY(ISNULL([parametros], N'{}'), '$.conferida', ?) WHERE [id] = ?")) {
                    st.setString(1, has ? "sim" : "nao");
                    st.setString(2, p.execId());
                    st.executeUpdate();
                }
                if (!has) {
                    try (PreparedStatement st = c.prepareStatement("UPDATE dbo.portal_3dx_plugins_execucoes SET "
                            + "[total_ok] = 0, [resumo] = N'Lote OK, mas o 3DSpace ficou sem miniatura (o lote não "
                            + "desenhou nada; em geral, conjunto sem geometria)' WHERE [id] = ? AND [status] = 'concluida'")) {
                        st.setString(1, p.execId());
                        st.executeUpdate();
                    }
                }
                c.commit();
            } catch (Exception e) {
                c.rollback();
                throw e;
            } finally {
                c.setAutoCommit(auto);
            }
            return null;
        });
    }

    private static void item(Connection c, Pendente p, boolean has) throws java.sql.SQLException {
        try (PreparedStatement st = c.prepareStatement("INSERT INTO dbo.portal_3dx_plugins_itens ([execucao_id], [ordem], "
                + "[sucesso], [acao], [alvo_physicalid], [alvo_tipo], [alvo_nome], [alvo_revisao], [alvo_titulo], [mensagem]) "
                + "VALUES (?, 2, ?, ?, ?, 'VPMReference', ?, ?, ?, ?)")) { // 1 = item do gerador
            st.setString(1, p.execId());
            st.setBoolean(2, has);
            st.setString(3, has ? "miniatura_confirmada" : "nao_confirmada");
            st.setString(4, p.pid());
            st.setString(5, p.name());
            st.setString(6, p.revision());
            st.setString(7, p.title());
            st.setString(8, has ? "Conferido no 3DSpace: a miniatura existe"
                    : "Conferido no 3DSpace: sem miniatura (sem PLMDerivedObjRepresentation do item nem do 3DShape; "
                            + "em geral, conjunto sem geometria)");
            st.executeUpdate();
        }
    }
}
