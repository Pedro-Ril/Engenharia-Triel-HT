package br.com.trielht.plm.miniatura.agente;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

/**
 * Testes do agente sem CATBatch: montagem do XML do lote (mesma forma do XML que o app da SKA gera e funciona em
 * producao) e leitura dos relatorios. Modelo sintetico: so os trechos do real, sem conexao nem licenca.
 * Uso: javac -d t src/.../*.java tool/LoteTest.java; java -cp t br.com.trielht.plm.miniatura.agente.LoteTest
 */
public class LoteTest {
    static int fails = 0;

    static void check(boolean ok, String what) {
        System.out.println((ok ? "ok   " : "FALHA ") + what);
        if (!ok) fails++;
    }

    static final String TEMPLATE = "<?xml version='1.0' encoding='UTF-8' ?>\n<!DOCTYPE root SYSTEM \"Parameters.dtd\">\n"
            + "<root batch_name = \"PLMNavRepBuilder\">\n<inputParameters>\n<![CDATA[ \n <ServerLicence_PLM1>LIC</ServerLicence_PLM1>\n"
            + "<inputDataLocation>PLM1\n     <PLM1CreationPreferences>(CreationPreferences)</PLM1CreationPreferences>\n"
            + "     <PLM1SelectObjID>AQJeAAAA==</PLM1SelectObjID> \n</inputDataLocation> \n<checker_input>\n<checker>PLMThumbnailBuilder\n"
            + "     <CachePath>C:\\Users\\x\\AppData\\Local\\DassaultSystemes\\CATTemp\\IdxVault\\</CachePath>\n"
            + "     <Compute2DThumbnail>Yes</Compute2DThumbnail>\n</checker> \n</checker_input>\n<Connection>\n"
            + "     <Connected_PLM1>CON</Connected_PLM1>\n</Connection>\n]]> \n</inputParameters>\n<outputParameters>\n"
            + "<folder id = \"targetDir\" destination = \"C:\\Users\\X\\Temp\\\" folderPath = \"C:\\Users\\X\\Temp\\\" type = \"bin\"/>\n"
            + "</outputParameters>\n</root>\n";

    public static void main(String[] a) throws Exception {
        Path tmp = Files.createTempDirectory("lotetest");
        Path tpl = tmp.resolve("modelo.xml");
        Files.writeString(tpl, TEMPLATE, StandardCharsets.UTF_8);
        Files.writeString(tmp.resolve("Parameters.dtd"), "<!-- dtd -->");

        List<Banco.Trabalho> jobs = List.of(
                new Banco.Trabalho("aaaaaaaa-1", "descoberta", "{\"major\":\"A\",\"minor\":\"\",\"modified\":\"x\"}",
                        "PID1", "prd-52114233-00134358", "A", "309949", 1),
                new Banco.Trabalho("bbbbbbbb-2", "carga_antiga", "{\"major\":\"B\",\"minor\":\"\"}", "PID2",
                        "prd-52114233-00000001", "B", "ENTRE EIXO 11468", 1),
                new Banco.Trabalho("cccccccc-3", "descoberta", null, "PID3", "prd-x&y", "A", "SEM RELATORIO", 1));
        Lote lote = new Lote(tmp, jobs);
        lote.prepare(tpl);
        String x = Files.readString(lote.xml);

        // 1) montagem
        check(!x.contains("PLM1SelectObjID"), "linha PLM1SelectObjID trocada");
        check(x.split("<PLM1SelectObj>", -1).length - 1 == 3, "um PLM1SelectObj por item");
        check(x.contains("(VALUE)prd-52114233-00134358(/VALUE)") && x.contains("ATTRIBUTE=\"majorrevision\" OP=\"EQ\" "
                + "TYPE=\"STRING\")(VALUE)A(/VALUE)"), "consulta por PLM_ExternalID + revisão maior");
        check(x.contains("(VALUE)prd-x&amp;y(/VALUE)"), "texto escapado para XML");
        check(x.contains("<CachePath>" + lote.dir.resolve("cache").toAbsolutePath() + "\\</CachePath>"), "CachePath do lote");
        check(x.contains("destination = \"" + lote.output.toAbsolutePath() + "\\\"")
                && x.contains("folderPath = \"" + lote.output.toAbsolutePath() + "\\\""), "targetDir do lote");
        check(x.contains("<ServerLicence_PLM1>LIC</ServerLicence_PLM1>") && x.contains("<Connected_PLM1>CON</Connected_PLM1>"),
                "licença e conexão intactas");
        check(Files.exists(lote.dir.resolve("Parameters.dtd")), "DTD copiado para o lote");

        // 2) modelo incompleto: erro (o agente devolve os itens para a fila)
        Path bad = tmp.resolve("ruim.xml");
        Files.writeString(bad, TEMPLATE.replace("<Connected_PLM1>CON</Connected_PLM1>", ""));
        boolean erro = false;
        try {
            new Lote(tmp, jobs).prepare(bad);
        } catch (java.io.IOException e) {
            erro = e.getMessage().contains("Connected_PLM1");
        }
        check(erro, "modelo sem conexão: erro com o trecho que falta");

        // 3) relatorios (textos copiados de um lote real do PLMThumbnailBuilder)
        Files.writeString(lote.output.resolve("309949A.htm"), "<html> &nbsp Results PLMThumbnailBuilder Report Source "
                + "Location : 3DEXPERIENCE Platform 309949A Object successfully processed .... Return Code= 0 </html>");
        Files.writeString(lote.output.resolve("ENTRE EIXO 11468B.htm"), "<html>Source Location : 3DEXPERIENCE Platform "
                + "ENTRE EIXO 11468B Object not processed .... Return Code= 1218 </html>");
        Files.writeString(lote.output.resolve("c423LOG.txt"), "Report Batch processed - ReturnCode= 1");
        Map<String, Banco.Resultado> r = lote.results();
        check(r.get("aaaaaaaa-1").ok() && "miniatura_gerada".equals(r.get("aaaaaaaa-1").acao()), "item com relatório OK");
        check(!r.get("bbbbbbbb-2").ok() && r.get("bbbbbbbb-2").mensagem().contains("1218"), "item com relatório de falha");
        check(!r.get("cccccccc-3").ok(), "item sem relatório e lote com falha: falha");

        // 4) sem relatorio do item, mas o geral diz que tudo foi processado
        Files.writeString(lote.output.resolve("c423LOG.txt"), "Batch successfully processed - ReturnCode= 0 All selected "
                + "Objects has been successfully processed");
        check(lote.results().get("cccccccc-3").ok(), "sem relatório do item, lote todo OK: gerada");

        // 5) parametros do Portal
        Map<String, Object> p = Config.parseFlat("{\"loteTamanho\":3,\"timeoutMin\":120,\"usarPlacaVideo\":true,\"x\":\"a\\\"b\"}");
        check(Integer.valueOf(3).equals(((Number) p.get("loteTamanho")).intValue()) && Boolean.TRUE.equals(p.get("usarPlacaVideo"))
                && "a\"b".equals(p.get("x")), "JSON plano dos parâmetros");

        // 6) falha do lote como um todo (console real do lote que caiu no TUMBSERVER01, 29/11/2026)
        Lote q = new Lote(tmp, jobs);
        q.exitCode = 139;
        q.console = "ERROR: Issue in file CATKinMechanismWkb.iid line 3 ... Trying direct run ... A system exception "
                + "occurred 0xc0000096 +====+ ! An unhandled exception occurred ! ... OMY_REQUEST_ABNORMAL_END: "
                + "terminated with abnormal status: [SERVER_DISCONNECTED] Terminating ...";
        check(q.falha() == Lote.Falha.QUEDA_APP, "queda do app (0xc0000096, código 139)");
        Lote lic = new Lote(tmp, jobs);
        lic.exitCode = 1;
        lic.console = "Checking DSLS license CNVISDC_RP: license not granted by the server";
        check(lic.falha() == Lote.Falha.LICENCA, "licença negada");
        Lote con = new Lote(tmp, jobs);
        con.exitCode = 2;
        con.console = "OMY_REQUEST_ABNORMAL_END: terminated with abnormal status: [SERVER_DISCONNECTED]";
        check(con.falha() == Lote.Falha.CONEXAO, "conexão caiu");
        Lote ok = new Lote(tmp, jobs);
        ok.exitCode = 0;
        ok.console = "ERROR: Issue in file CATKinMechanismWkb.iid line 3 ... OpenGL : 3.3 (Core Profile) Mesa 17.3.4 ... "
                + "CATFCSClient::Checkin FCSClient Server reply status code: 200";
        check(ok.falha() == Lote.Falha.NENHUMA, "lote normal (os avisos de .iid aparecem sempre): sem falha do ambiente");

        // 7) app da SKA nesta maquina (trava com PID vivo e o nome desta maquina)
        Path home = Files.createTempDirectory("agentehome");
        Path ska = Files.createDirectories(home.resolve("SKA").resolve("3DXThumbnailGeneratorPRD"));
        Files.writeString(home.resolve("agente.properties"), "ambiente=TESTE\nskaPasta="
                + home.resolve("SKA").toString().replace("\\", "\\\\") + "\n");
        Ambiente amb = new Ambiente(new Config(home));
        Files.writeString(ska.resolve("execution.lock"), "{\"ProcessId\": " + ProcessHandle.current().pid()
                + ", \"MachineName\": \"" + Ambiente.hostName() + "\"}");
        check(amb.skaActiveHere() != null, "SKA ativa nesta máquina: detectada");
        Files.writeString(ska.resolve("execution.lock"), "{\"ProcessId\": " + ProcessHandle.current().pid()
                + ", \"MachineName\": \"OUTRA-MAQUINA\"}");
        check(amb.skaActiveHere() == null, "trava de outra máquina (cópia da VM): ignorada");
        Files.writeString(ska.resolve("execution.lock"), "{\"ProcessId\": 999999, \"MachineName\": \""
                + Ambiente.hostName() + "\"}");
        check(amb.skaActiveHere() == null, "trava com processo morto: ignorada");

        // 8) consulta real ao Agendador de Tarefas (0.2.0 mandava o script com aspas quebradas e sempre voltava vazio):
        //    com a pasta do Windows, tem que achar alguma tarefa do proprio Windows
        if (System.getProperty("os.name", "").toLowerCase().startsWith("windows")) {
            Path h2 = Files.createTempDirectory("agentehome2");
            Files.writeString(h2.resolve("agente.properties"), "ambiente=TESTE\nskaPasta=C:\\\\Windows\\\\system32\n");
            List<String> tarefas = new Ambiente(new Config(h2)).skaTasksEnabled();
            check(!tarefas.isEmpty(), "consulta ao Agendador funciona (" + tarefas.size() + " tarefa(s) do Windows)");
        }

        System.out.println(fails == 0 ? "TODOS OK" : fails + " FALHA(S)");
        System.exit(fails == 0 ? 0 : 1);
    }
}
