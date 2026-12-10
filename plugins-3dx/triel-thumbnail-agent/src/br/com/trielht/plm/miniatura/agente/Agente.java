package br.com.trielht.plm.miniatura.agente;

import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.channels.FileLock;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * Miniaturas: gerador (plugin "thumbnail-builder"). Agente Windows que roda ao lado do app 3DEXPERIENCE:
 * pega da fila do Portal os itens que o "thumbnail-discovery" achou sem miniatura, gera pelo PLMThumbnailBuilder da
 * Dassault (CATBatchStarter) e registra o resultado de cada item. Base: 3DXThumbnailGenerator da SKA.
 *
 * Uso: java -jar TrielThumbnailAgent.jar [--parar]   (na pasta do agente, com agente.properties)
 * --parar grava o arquivo "parar": o agente termina o lote em andamento e sai.
 *
 * Modos (Portal): DESLIGADO = so da sinal de vida; SIMULACAO = monta o XML do lote e registra, sem chamar o
 * CATBatch (execucao "ignorada"); ATIVO = gera. Nunca roda junto com outro CATBatch (ex.: o app da SKA): espera.
 */
public final class Agente {

    static final String VERSION = "0.2.2";
    static final String[][] RELEASES = {
            {"0.2.2", "2026-12-10", "Outro CATBatch rodando nesta máquina (ex.: o lote do outro ambiente) só faz o "
                    + "agente esperar: não reprova mais o autoteste nem gera aviso."},
            {"0.2.1", "2026-11-29", "Corrige a conferência da tarefa agendada da SKA nesta máquina (a consulta "
                    + "ao Agendador falhava em silêncio e o aviso nunca aparecia) e o acento no console."},
            {"0.2.0", "2026-11-29", "Confere o ambiente antes de cada lote e no autoteste: app da SKA ativo nesta "
                    + "máquina, tarefa agendada da SKA habilitada, outro CATBatch, sessão gráfica, espaço em disco. Queda "
                    + "do app, licença e conexão viram falha do ambiente: itens voltam para a fila e o agente pausa "
                    + "(5 a 60 min). agente.cmd se reergue sozinho e --instalar cria a tarefa de logon."},
            {"0.1.0", "2026-11-28", "Agente Windows que gera as miniaturas da fila pelo PLMThumbnailBuilder da Dassault "
                    + "(CATBatchStarter), no formato do 3DXThumbnailGenerator da SKA, com fila, saúde, autoteste e "
                    + "registro no Portal. Espera se outro CATBatch estiver rodando."}};

    private final Config cfg;
    private final Banco db;
    private final LocalDateTime started = LocalDateTime.now();
    private final String md5;
    private String lastError;
    private LocalDateTime lastErrorAt;
    private long lastHeartbeat;
    private long lastOrphanCheck;
    private long lastWaitEvent;
    private boolean releasesDone;
    private final Ambiente ambiente;
    private volatile Ambiente.Estado estado;
    private volatile boolean runningBatch;
    private long lastEnvEvent;
    private String lastEnvMsg;
    /** Pausa por falha do ambiente (queda do app, licenca, conexao): ate quando e quantas seguidas. */
    private long pauseUntil;
    private int envFailures;
    private String pauseReason;

    private Agente(Config cfg) {
        this.cfg = cfg;
        this.db = new Banco(cfg);
        this.md5 = jarMd5();
        this.ambiente = new Ambiente(cfg);
    }

    public static void main(String[] args) throws Exception {
        Path home = Path.of(System.getProperty("agente.pasta", ".")).toAbsolutePath().normalize();
        if (args.length > 0 && "--parar".equals(args[0])) {
            Files.writeString(home.resolve("parar"), LocalDateTime.now().toString());
            System.out.println("Pedido de parada gravado; o agente termina o lote em andamento e sai.");
            return;
        }
        if (args.length > 0 && "--versao".equals(args[0])) {
            System.out.println("TrielThumbnailAgent " + VERSION);
            return;
        }
        Log.init(home.resolve("logs"));
        Config cfg = new Config(home);
        if (cfg.ambiente() == null) {
            Log.error("agente.properties sem ambiente=TESTE|PRODUCAO: nada a fazer", null);
            System.exit(2);
        }
        try (RandomAccessFile f = new RandomAccessFile(home.resolve("agente.lock").toFile(), "rw");
             FileLock lock = f.getChannel().tryLock()) {
            if (lock == null) {
                Log.warn("Outro agente já está rodando nesta pasta; saindo.");
                System.exit(3); // agente.cmd nao relanca com este codigo
            }
            Files.deleteIfExists(home.resolve("parar"));
            new Agente(cfg).loop();
        }
    }

    // ------------------------------------------------------------------ laco

    private void loop() throws InterruptedException {
        Log.info("TrielThumbnailAgent " + VERSION + " (" + cfg.ambiente() + ", nó " + cfg.node() + ")");
        boolean boot = true;
        while (!Files.exists(cfg.home.resolve("parar"))) {
            int sleepSec = 15;
            try {
                if (System.currentTimeMillis() - cfg.refreshedAt > 30_000) db.refreshConfig();
                if (boot || System.currentTimeMillis() - lastOrphanCheck > 5 * 60_000L) {
                    int n = db.recoverOrphans(boot, cfg.integer("timeoutMin", 120) + 15);
                    if (n > 0) db.event("aviso", n + " trabalho(s) parado(s) no meio voltaram para a fila", null, null);
                    boot = false;
                    lastOrphanCheck = System.currentTimeMillis();
                }
                heartbeat(false);
                if (!cfg.off()) sleepSec = work();
            } catch (Exception e) {
                error("Ciclo do agente", e);
                db.close();
                sleepSec = 60;
            }
            sleep(sleepSec);
        }
        Log.info("Parada pedida (arquivo 'parar'): agente encerrado.");
        db.event("info", "Agente parado pelo pedido de parada", null, null);
        db.close();
    }

    /** Um lote, se houver trabalho. Devolve quantos segundos esperar ate o proximo ciclo. */
    private int work() throws Exception {
        if (System.currentTimeMillis() < pauseUntil) return 30;
        Ambiente.Estado st = ambiente.check();
        estado = st;
        if (!st.bloqueios().isEmpty()) {
            String msg = "Lotes em espera: " + String.join("; ", st.bloqueios());
            // um aviso por hora, ou quando o motivo mudar
            if (!msg.equals(lastEnvMsg) || System.currentTimeMillis() - lastEnvEvent > 3_600_000L) {
                lastEnvMsg = msg;
                lastEnvEvent = System.currentTimeMillis();
                db.event("aviso", msg, null, null);
                Log.warn(msg);
            }
            return 30;
        }
        if (!st.esperas().isEmpty()) {
            // espera normal (ex.: lote do outro ambiente nesta maquina): so no log, uma vez por motivo ou por hora
            String msg = "Lotes em espera: " + String.join("; ", st.esperas());
            if (!msg.equals(lastEnvMsg) || System.currentTimeMillis() - lastEnvEvent > 3_600_000L) {
                lastEnvMsg = msg;
                lastEnvEvent = System.currentTimeMillis();
                Log.info(msg);
            }
            return 30;
        }
        lastEnvMsg = null;
        List<Banco.Trabalho> jobs = db.claim(Math.max(1, Math.min(20, cfg.integer("loteTamanho", 3))));
        if (jobs.isEmpty()) return 15;
        Lote lote = new Lote(cfg.work(), jobs);
        try {
            lote.prepare(cfg.template());
        } catch (Exception e) {
            for (Banco.Trabalho j : jobs) db.requeue(j, "Não foi possível montar o lote: " + e.getMessage(), 3, 30);
            error("Montagem do lote", e);
            return 60;
        }
        if (cfg.simulate()) {
            for (Banco.Trabalho j : jobs) {
                db.finish(j, "ignorada", new Banco.Resultado(true, "seria_gerada", "XML do lote: " + lote.xml,
                        "Simulação: lote montado, o CATBatch não foi chamado"), null);
            }
            Log.info("Simulação: lote montado para " + jobs.size() + " item(ns) em " + lote.dir);
            return 5;
        }
        Log.info("Lote " + lote.dir.getFileName() + ": " + jobs.stream().map(Banco.Trabalho::label).toList());
        try {
            runningBatch = true;
            lote.run(cfg.catBatch(), cfg.flag("usarPlacaVideo", true), cfg.integer("timeoutMin", 120), () -> {
                try {
                    db.touch(jobs);
                    heartbeat(true);
                } catch (Exception e) {
                    Log.warn("Sinal de vida durante o lote: " + e.getMessage());
                }
            });
        } catch (Exception e) {
            runningBatch = false;
            for (Banco.Trabalho j : jobs) db.requeue(j, "CATBatch não iniciou: " + e.getMessage(), 3, 30);
            error("CATBatch não iniciou", e);
            return 60;
        }
        runningBatch = false;
        if (lote.timedOut) {
            for (Banco.Trabalho j : jobs) db.requeue(j, "Tempo esgotado no lote. " + lote.detail(), 3, 10);
            db.event("aviso", "Lote com tempo esgotado (" + cfg.integer("timeoutMin", 120) + " min): itens voltaram para a fila",
                    lote.detail(), null);
            return cfg.integer("pausaEntreLotesSeg", 30);
        }
        Lote.Falha falha = lote.falha();
        if (falha != Lote.Falha.NENHUMA) {
            envFailures++;
            int min = Math.min(60, 5 * (1 << Math.min(4, envFailures - 1))); // 5, 10, 20, 40, 60 min
            pauseUntil = System.currentTimeMillis() + min * 60_000L;
            pauseReason = falha.descricao + " (" + envFailures + "ª seguida; retomo às "
                    + java.time.LocalTime.now().plusMinutes(min).withNano(0) + ")";
            String erro = "Falha do ambiente: " + falha.descricao + ". " + lote.detail();
            for (Banco.Trabalho j : jobs) {
                // queda do app pode ser do modelo: gasta a tentativa; licenca/conexao nao
                if (falha == Lote.Falha.QUEDA_APP) db.requeue(j, erro, 3, min);
                else db.requeueKeepAttempt(j, erro, min);
            }
            lastError = Banco.cut(erro, 4000);
            lastErrorAt = LocalDateTime.now();
            db.event("erro", "Lote interrompido: " + falha.descricao + ". Itens de volta na fila; agente pausado por " + min
                    + " min", lote.detail(), null);
            Log.warn("Lote " + lote.dir.getFileName() + ": " + falha.descricao + " (código " + lote.exitCode
                    + "); pausa de " + min + " min");
            return 30;
        }
        envFailures = 0;
        pauseReason = null;
        Map<String, Banco.Resultado> res = lote.results();
        int ok = 0;
        for (Banco.Trabalho j : jobs) {
            Banco.Resultado r = res.get(j.id());
            db.finish(j, r.ok() ? "concluida" : "falha", r, r.ok() ? null : lote.detail());
            if (r.ok()) ok++;
        }
        Log.info("Lote " + lote.dir.getFileName() + " terminou (código " + lote.exitCode + "): " + ok + "/" + jobs.size()
                + " gerado(s)");
        cleanup();
        return cfg.integer("pausaEntreLotesSeg", 30);
    }

    // ------------------------------------------------------------------ saude

    private void heartbeat(boolean force) {
        if (!force && System.currentTimeMillis() - lastHeartbeat < 60_000) return;
        lastHeartbeat = System.currentTimeMillis();
        try {
            if (!releasesDone) {
                for (String[] r : RELEASES) db.registerRelease(r[0], r[1], r[2]);
                releasesDone = true;
            }
            db.heartbeat(VERSION, md5, started, selfTest(), db.pending(), lastError, lastErrorAt);
            lastError = null;
            lastErrorAt = null;
        } catch (Exception e) {
            Log.warn("Sinal de vida não gravado: " + e.getMessage());
        }
    }

    /** Autoteste: conferencia do ambiente (Ambiente) + pausa por falha do ambiente. */
    private String[] selfTest() {
        Ambiente.Estado st = ambiente.check(runningBatch);
        estado = st;
        List<String> parts = new ArrayList<>();
        if (pauseReason != null && System.currentTimeMillis() < pauseUntil) parts.add("Pausado: " + pauseReason);
        parts.addAll(st.bloqueios());
        boolean ok = parts.isEmpty();
        parts.addAll(st.esperas()); // espera normal: aparece no detalhe, sem reprovar o autoteste
        parts.addAll(st.avisos());
        parts.add("sessão " + st.sessao());
        return new String[] {ok ? "ok" : "falha", String.join("; ", parts)};
    }

    private void error(String where, Exception e) {
        String msg = where + ": " + e.getMessage();
        Log.error(where, e);
        lastError = Banco.cut(msg, 4000);
        lastErrorAt = LocalDateTime.now();
        db.event("aviso", msg, null, null);
    }

    // ------------------------------------------------------------------ utilitarios

    /** Apaga lotes mais antigos que diasGuardarLotes (so a pasta lotes deste agente). */
    private void cleanup() {
        Path lotes = cfg.work().resolve("lotes");
        long limit = System.currentTimeMillis() - Math.max(1, cfg.integer("diasGuardarLotes", 7)) * 86_400_000L;
        try (Stream<Path> s = Files.list(lotes)) {
            for (Path d : s.filter(Files::isDirectory).toList()) {
                if (Files.getLastModifiedTime(d).toMillis() < limit) deleteTree(d);
            }
        } catch (IOException e) {
            Log.warn("Limpeza dos lotes: " + e.getMessage());
        }
    }

    private static void deleteTree(Path d) throws IOException {
        try (Stream<Path> w = Files.walk(d)) {
            for (Path p : w.sorted(java.util.Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
        }
    }

    private static String jarMd5() {
        try {
            Path jar = Path.of(Agente.class.getProtectionDomain().getCodeSource().getLocation().toURI());
            if (!Files.isRegularFile(jar)) return null;
            MessageDigest md = MessageDigest.getInstance("MD5");
            try (InputStream in = Files.newInputStream(jar)) {
                md.update(in.readAllBytes());
            }
            return HexFormat.of().formatHex(md.digest());
        } catch (Exception e) {
            return null;
        }
    }

    private static void sleep(int seconds) throws InterruptedException {
        Thread.sleep(Math.max(1, seconds) * 1000L);
    }
}
