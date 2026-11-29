package br.com.trielht.plm.duplicacao;

import br.com.trielht.plm.core.AdvancedDuplicateEvents;
import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.PluginConfig;

import jakarta.json.Json;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Miniatura ao passar o mouse (0.3.0). Tres enderecos, todos so com o plugin fora de DESLIGADO:
 *
 * 1) GET /webapps/AdvancedView/AdvancedView.js (a janela da Dassault): sai como veio + um carregador pequeno e fixo
 *    no fim. O carregador so pede o (2). O navegador e o proxy do 3DDashboard guardam este arquivo por ate 7 dias,
 *    por isso o carregador nao decide nada: quem decide e o (2), sem cache, a cada janela aberta.
 * 2) GET /webapps/TrielAdvancedDuplicate/miniatura.js: em ATIVO com o parametro miniatura marcado (padrao: desmarcado) devolve o codigo do
 *    balao; em SIMULACAO ou com miniatura desligada, um script vazio. Sem cache.
 * 3) GET /webapps/TrielAdvancedDuplicate/evento?v=..&m=..: falhas vistas no navegador viram evento "aviso" no Portal
 *    (no maximo LIMITE_EVENTOS por dia por no).
 * 4) GET /webapps/TrielAdvancedDuplicate/orientacao?pid=..: {"girar":true} para montagem SOLIDWORKS (0.4.0), cuja
 *    imagem o balao mostra girada como no 3DPlay. So leitura; resposta guardada por item.
 * 5) POST /webapps/TrielAdvancedDuplicate/descricoes (0.4.0): descricao dos itens da janela (so usuario logado;
 *    leitura com o contexto de sistema), para a coluna Descricao que o script inclui (e a janela maior).
 *
 * Plugin DESLIGADO: os tres passam direto (o 2 e o 3 dao 404 da propria TomEE e o carregador ja guardado nao faz
 * nada). Qualquer erro aqui: a resposta original sai como veio.
 */
final class ThumbnailUi {

    static final String UI_JS = "/webapps/AdvancedView/AdvancedView.js";
    static final String SCRIPT = "/webapps/TrielAdvancedDuplicate/miniatura.js";
    static final String EVENT = "/webapps/TrielAdvancedDuplicate/evento";
    static final String ORIENT = "/webapps/TrielAdvancedDuplicate/orientacao";
    static final String DESCR = "/webapps/TrielAdvancedDuplicate/descricoes";
    private static final int MAX_DESCR = 6000;

    /** Contexto de seguranca da consulta de orientacao (so leitura), o mesmo padrao dos outros plugins. */
    private static final String ROLE = "ctx::VPLMAdmin.Company Name.Default";
    private static final java.util.regex.Pattern PID = java.util.regex.Pattern.compile("^[0-9A-Fa-f]{32}$");
    /** physicalid -> montagem SOLIDWORKS? (uma consulta por item enquanto o no estiver no ar; ate 5000 itens) */
    private static final java.util.Map<String, Boolean> ORIENT_CACHE = java.util.Collections.synchronizedMap(
            new java.util.LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(java.util.Map.Entry<String, Boolean> e) {
                    return size() > 5000;
                }
            });
    private static final AtomicInteger ORIENT_ERRORS = new AtomicInteger();

    /** Muda so quando o carregador mudar: entra no ETag do AdvancedView.js para os caches nao misturarem versoes. */
    static final String LOADER_VERSION = "1";

    static final String LOADER = "\n;/* Triel-HT advanced-duplicate: miniatura (carregador v" + LOADER_VERSION + ") */"
            + "(function(){try{if(window.__trielAdvDupLoader)return;window.__trielAdvDupLoader=1;"
            + "var u=require.toUrl(\"DS/TrielAdvancedDuplicate/miniatura.js\");var s=document.createElement(\"script\");"
            + "s.async=true;s.src=u+(u.indexOf(\"?\")<0?\"?\":\"&\")+\"t=\"+Date.now();s.onerror=function(){};"
            + "(document.head||document.documentElement).appendChild(s);}catch(e){}})();\n";

    /** Trecho que identifica o arquivo certo (o define da arvore da janela, dentro do arquivo agrupado). */
    static final String UI_MARKER = "define(\"DS/AdvancedView/AdvancedTree\"";

    private static final int LIMITE_EVENTOS = 50;
    private static final AtomicInteger EVENTS = new AtomicInteger();
    private static volatile LocalDate eventsDay = LocalDate.now();
    private static volatile String script;

    private ThumbnailUi() {
    }

    static boolean handles(String path) {
        return UI_JS.equals(path) || SCRIPT.equals(path) || EVENT.equals(path) || ORIENT.equals(path)
                || DESCR.equals(path);
    }

    static void handle(String path, HttpServletRequest req, HttpServletResponse res, FilterChain chain,
                       PluginConfig.Settings cfg) throws IOException, ServletException {
        if (DESCR.equals(path)) {
            if ("POST".equals(req.getMethod())) descriptions(req, res, cfg);
            else chain.doFilter(req, res);
            return;
        }
        if (!"GET".equals(req.getMethod()) && !"HEAD".equals(req.getMethod())) {
            chain.doFilter(req, res);
            return;
        }
        switch (path) {
            case UI_JS -> appendLoader(req, res, chain, cfg);
            case SCRIPT -> serveScript(res, cfg);
            case ORIENT -> orientation(req, res, cfg);
            default -> clientEvent(req, res);
        }
    }

    // ---------------------------------------------------------------- 1) carregador no AdvancedView.js

    private static void appendLoader(HttpServletRequest req, HttpServletResponse res, FilterChain chain,
                                     PluginConfig.Settings cfg) throws IOException, ServletException {
        if (!cfg.flag("miniatura", false) || !"GET".equals(req.getMethod())) {
            chain.doFilter(req, res);
            return;
        }
        BufferedResponse buffered = new BufferedResponse(res, 5_000_000);
        try {
            chain.doFilter(new FullRequest(req), buffered); // sem 304/Range: precisa do arquivo inteiro para emendar
        } finally {
            if (req.isAsyncStarted()) buffered.passThrough();
        }
        if (buffered.passedThrough()) return;
        byte[] original = buffered.bytes();
        byte[] out = original;
        try {
            String type = String.valueOf(buffered.getContentType()).toLowerCase(Locale.ROOT);
            if (buffered.getStatus() == 200 && type.contains("javascript") && buffered.getHeader("Content-Encoding") == null
                    && original.length > 0) {
                String text = new String(original, StandardCharsets.UTF_8);
                if (text.contains(UI_MARKER) && !text.contains("__trielAdvDupLoader")) {
                    out = (text + LOADER).getBytes(StandardCharsets.UTF_8);
                    String etag = buffered.getHeader("ETag");
                    if (etag != null && etag.endsWith("\"")) {
                        res.setHeader("ETag", etag.substring(0, etag.length() - 1) + "-triel" + LOADER_VERSION + "\"");
                    } else {
                        res.setHeader("ETag", "W/\"triel" + LOADER_VERSION + "-" + original.length + "\"");
                    }
                } else if (!text.contains(UI_MARKER)) {
                    event("aviso", "miniatura: AdvancedView.js sem o trecho esperado; janela padrão do 3DX", null);
                }
            }
        } catch (Throwable e) {
            out = original;
            event("aviso", "miniatura: erro ao preparar a janela (" + Core.rootMessage(e) + "): janela padrão do 3DX",
                    null);
        }
        res.setContentLength(out.length);
        res.getOutputStream().write(out);
    }

    /** Pedido sem os cabecalhos condicionais e de faixa: a resposta vem sempre 200 com o arquivo inteiro. */
    static final class FullRequest extends HttpServletRequestWrapper {
        private static final Set<String> HIDDEN = Set.of("if-none-match", "if-modified-since", "if-range", "range",
                "if-match", "if-unmodified-since");

        FullRequest(HttpServletRequest req) {
            super(req);
        }

        private static boolean hidden(String name) {
            return name != null && HIDDEN.contains(name.toLowerCase(Locale.ROOT));
        }

        @Override
        public String getHeader(String name) {
            return hidden(name) ? null : super.getHeader(name);
        }

        @Override
        public Enumeration<String> getHeaders(String name) {
            return hidden(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
        }

        @Override
        public long getDateHeader(String name) {
            return hidden(name) ? -1 : super.getDateHeader(name);
        }

        @Override
        public Enumeration<String> getHeaderNames() {
            return Collections.enumeration(Collections.list(super.getHeaderNames()).stream()
                    .filter(n -> !hidden(n)).toList());
        }
    }

    // ---------------------------------------------------------------- 2) codigo do balao

    private static void serveScript(HttpServletResponse res, PluginConfig.Settings cfg) throws IOException {
        String body;
        if (cfg.simulate() || !cfg.flag("miniatura", false)) {
            body = "/* Triel-HT advanced-duplicate: miniatura desligada (" + (cfg.simulate() ? "modo Simulação"
                    : "parâmetro miniatura") + ") */\n";
        } else {
            String cfgJson = Json.createObjectBuilder()
                    .add("versao", AdvancedDuplicateModule.VERSION)
                    .add("atrasoMs", clamp(cfg.integer("miniaturaAtrasoMs", 350), 0, 3000))
                    .add("largura", clamp(cfg.integer("miniaturaLargura", 200), 80, 600))
                    .add("timeoutMs", clamp(cfg.integer("miniaturaTimeoutMs", 5000), 500, 30000))
                    .add("girar", !cfg.flag("miniaturaNaoGirar", false))
                    .add("descricao", !cfg.flag("janelaSemDescricao", false))
                    .add("larguraJanela", clamp(cfg.integer("janelaLarguraPct", 98), 0, 100))
                    .add("alturaJanela", clamp(cfg.integer("janelaAlturaPct", 95), 0, 100))
                    .build().toString();
            body = template().replace("__CFG__", cfgJson);
        }
        byte[] out = body.getBytes(StandardCharsets.UTF_8);
        res.setStatus(200);
        res.setContentType("text/javascript;charset=UTF-8");
        res.setHeader("Cache-Control", "no-store, no-cache, max-age=0");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
        res.setContentLength(out.length);
        res.getOutputStream().write(out);
    }

    static String template() throws IOException {
        String s = script;
        if (s == null) {
            try (InputStream in = ThumbnailUi.class.getResourceAsStream("/META-INF/triel-advanced-duplicate/miniatura.js")) {
                if (in == null) throw new IOException("miniatura.js ausente no jar");
                s = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            }
            script = s;
        }
        return s;
    }

    private static int clamp(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    // ---------------------------------------------------------------- 4) orientacao (montagem SOLIDWORKS?)

    /**
     * GET orientacao?pid=physicalid -> {"girar":true|false}. A miniatura que o lote PLMThumbnailBuilder da Dassault
     * grava para uma montagem SOLIDWORKS sai com o eixo Z para cima; o 3DPlay mostra a montagem com o Y para cima.
     * Como as duas vistas sao isometricas do mesmo ponto, girar a imagem -120 graus no plano deixa igual ao 3DPlay
     * (conferido em 29/11/2026 com 289999, 309949 e 73938). As pecas ja saem certas e nao giram.
     * Montagem SOLIDWORKS = VPMReference com componentes (from[VPMInstance]) e item de CAD externo (to[XCADItem]).
     */
    private static void orientation(HttpServletRequest req, HttpServletResponse res, PluginConfig.Settings cfg)
            throws IOException {
        String pid = String.valueOf(req.getParameter("pid"));
        boolean rotate = false;
        if (!cfg.simulate() && cfg.flag("miniatura", false) && !cfg.flag("miniaturaNaoGirar", false)
                && PID.matcher(pid).matches()) {
            String key = pid.toUpperCase(Locale.ROOT);
            Boolean known = ORIENT_CACHE.get(key);
            if (known == null) {
                try {
                    known = isSolidworksAssembly(key);
                    ORIENT_CACHE.put(key, known);
                } catch (Throwable e) {
                    known = false; // sem resposta: mostra como veio, sem girar (nao guarda no cache)
                    if (ORIENT_ERRORS.incrementAndGet() <= 3) {
                        event("aviso", "miniatura: consulta de orientação falhou (" + Core.rootMessage(e)
                                + "); a imagem sai sem girar", null);
                    }
                }
            }
            rotate = known;
        }
        byte[] out = ("{\"girar\":" + rotate + "}").getBytes(StandardCharsets.UTF_8);
        res.setStatus(200);
        res.setContentType("application/json;charset=UTF-8");
        res.setHeader("Cache-Control", "no-store");
        res.setContentLength(out.length);
        res.getOutputStream().write(out);
    }

    static boolean isSolidworksAssembly(String pid) throws Exception {
        boolean[] r = {false};
        br.com.trielht.plm.core.Mx.asSystem(ROLE, ctx -> {
            // ordem: type | tem componentes | item de CAD externo
            String[] f = Core.split(br.com.trielht.plm.core.Mx.mql(ctx, "print bus $1 select $2 $3 $4 dump $5", pid,
                    "type", "from[VPMInstance]", "to[XCADItem]", Core.SEP), 3);
            r[0] = f.length >= 3 && "VPMReference".equals(f[0].trim()) && "TRUE".equalsIgnoreCase(f[1].trim())
                    && "TRUE".equalsIgnoreCase(f[2].trim());
        });
        return r[0];
    }

    // ---------------------------------------------------------------- 5) descricoes (coluna Descricao da janela)

    /**
     * POST descricoes, corpo = physicalids separados por virgula ou quebra de linha -> {"physicalid":"descricao",...}.
     * So para usuario logado no 3DSpace (sem sessao: 401 e a janela fica sem a coluna); a leitura usa o contexto de
     * sistema com o papel padrao, so leitura, em lotes de 200 por consulta (um a um se o lote nao trouxer nada).
     */
    private static void descriptions(HttpServletRequest req, HttpServletResponse res, PluginConfig.Settings cfg)
            throws IOException {
        res.setHeader("Cache-Control", "no-store");
        if (cfg.simulate() || !cfg.flag("miniatura", false) || cfg.flag("janelaSemDescricao", false)) {
            res.setStatus(404);
            return;
        }
        if (userContext(req) == null) {
            res.setStatus(401);
            return;
        }
        // formulario ids=... (o forward do BypassAuthFilter pode ja ter lido o corpo); sem o parametro, o corpo cru
        String body = req.getParameter("ids");
        if (body == null) body = new String(req.getInputStream().readNBytes(MAX_DESCR * 40), StandardCharsets.US_ASCII);
        java.util.LinkedHashSet<String> ids = new java.util.LinkedHashSet<>();
        for (String s : body.split("[,\\s]+")) {
            if (PID.matcher(s).matches()) ids.add(s.toUpperCase(Locale.ROOT));
            if (ids.size() >= MAX_DESCR) break;
        }
        jakarta.json.JsonObjectBuilder out = Json.createObjectBuilder();
        java.util.List<String> all = new java.util.ArrayList<>(ids);
        long t0 = System.nanoTime();
        String[] firstError = {null};
        try {
            // a sessao so confirma que e um usuario logado; a leitura usa o contexto de sistema com o papel padrao
            // (o contexto da sessao vem sem contexto de seguranca e nao enxerga os itens do VPLM)
            br.com.trielht.plm.core.Mx.asSystem(ROLE, sys -> {
                for (int i = 0; i < all.size(); i += 200) {
                    java.util.List<String> part = all.subList(i, Math.min(all.size(), i + 200));
                    int found = 0;
                    try {
                        // ordem: tipo|nome|revisao (fixos do temp query) + physicalid|descricao
                        String r = br.com.trielht.plm.core.Mx.mql(sys, "temp query bus $1 $2 $3 where $4 select $5 $6 dump $7",
                                "VPMReference", "*", "*", "physicalid matchlist '" + String.join(",", part) + "' ','",
                                "physicalid", "attribute[PLMEntity.V_description]", Core.SEP);
                        for (String line : Core.lines(r)) {
                            String[] f = Core.split(line, 5);
                            if (f.length >= 5) {
                                found++;
                                if (!f[4].isBlank()) out.add(f[3].trim().toUpperCase(Locale.ROOT), f[4].trim());
                            }
                        }
                    } catch (Exception e) {
                        found = 0;
                        if (firstError[0] == null) firstError[0] = "lote: " + Core.rootMessage(e);
                    }
                    if (found == 0) { // consulta em lote sem resultado: um a um (mais lento, mas certo)
                        for (String pid : part) {
                            try {
                                String[] f = Core.split(br.com.trielht.plm.core.Mx.mql(sys, "print bus $1 select $2 dump $3",
                                        pid, "attribute[PLMEntity.V_description]", Core.SEP), 1);
                                if (f.length >= 1 && !f[0].isBlank()) out.add(pid, f[0].trim());
                            } catch (Exception e) {
                                // item que o 3DSpace nao acha (ex.: instancia): sem descricao
                                if (firstError[0] == null) firstError[0] = "item: " + Core.rootMessage(e);
                            }
                        }
                    }
                }
            });
        } catch (Throwable e) {
            if (ORIENT_ERRORS.incrementAndGet() <= 3) {
                event("aviso", "janela: consulta das descrições falhou (" + Core.rootMessage(e) + "); a coluna fica vazia",
                        null);
            }
            res.setStatus(500);
            return;
        }
        Core.LOG.debug("[TRIEL-{}] descricoes: {} itens em {} ms", AdvancedDuplicateModule.KEY, all.size(),
                (System.nanoTime() - t0) / 1_000_000);
        jakarta.json.JsonObject result = out.build();
        byte[] json = result.toString().getBytes(StandardCharsets.UTF_8);
        res.setHeader("X-Triel-Itens", all.size() + "/" + result.size());
        if (firstError[0] != null) res.setHeader("X-Triel-Erro", Core.ascii(Core.cut(firstError[0], 300)));
        res.setStatus(200);
        res.setContentType("application/json;charset=UTF-8");
        res.setContentLength(json.length);
        res.getOutputStream().write(json);
    }

    /** Contexto do usuario logado no 3DSpace (o mesmo das paginas JSP); null = sem sessao. */
    static matrix.db.Context userContext(HttpServletRequest req) {
        try {
            jakarta.servlet.http.HttpSession s = req.getSession(false);
            if (s == null) return null;
            for (java.lang.reflect.Method m : Class.forName("com.matrixone.servlet.Framework").getMethods()) {
                if ("getFrameContext".equals(m.getName()) && m.getParameterCount() == 1
                        && m.getParameterTypes()[0].isInstance(s)) {
                    Object c = m.invoke(null, s);
                    return c instanceof matrix.db.Context ctx ? ctx : null;
                }
            }
        } catch (Throwable e) {
            Core.LOG.debug("[TRIEL-{}] sem contexto do usuario: {}", AdvancedDuplicateModule.KEY, e.toString());
        }
        return null;
    }

    // ---------------------------------------------------------------- 3) falhas vistas no navegador

    private static void clientEvent(HttpServletRequest req, HttpServletResponse res) {
        try {
            LocalDate today = LocalDate.now();
            if (!today.equals(eventsDay)) {
                eventsDay = today;
                EVENTS.set(0);
            }
            if (EVENTS.incrementAndGet() <= LIMITE_EVENTOS) {
                String m = Core.cut(String.valueOf(req.getParameter("m")), 300);
                String v = Core.cut(String.valueOf(req.getParameter("v")), 20);
                event("aviso", "miniatura (navegador, v" + v + "): " + m + "; a janela seguiu no padrão do 3DX", null);
            }
        } catch (Throwable e) {
            Core.LOG.warn("[TRIEL-{}] evento da miniatura ignorado: {}", AdvancedDuplicateModule.KEY, e.toString());
        }
        res.setStatus(204);
        res.setHeader("Cache-Control", "no-store");
    }

    private static void event(String level, String msg, String detail) {
        Core.LOG.info("[TRIEL-{}] {}", AdvancedDuplicateModule.KEY, msg);
        AdvancedDuplicateEvents.event(AdvancedDuplicateModule.KEY, level, msg, detail);
    }
}
