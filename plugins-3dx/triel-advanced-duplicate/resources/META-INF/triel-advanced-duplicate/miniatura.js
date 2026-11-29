/*
 * Triel-HT - plugin advanced-duplicate: miniatura do item ao passar o mouse no Titulo, na janela de Duplicacao
 * avancada (montagem SOLIDWORKS girada como no 3DPlay), janela maior e coluna Descricao (0.4.0).
 * Entregue pelo AdvancedDuplicateFilter (sem cache) so com o plugin em Ativo; __CFG__ e trocado pela
 * configuracao do Portal. Tudo dentro de try/catch: qualquer falha esconde o balao e a janela segue como a da Dassault.
 * Falhas vao (no maximo 3 por janela) para /webapps/TrielAdvancedDuplicate/evento e aparecem nos eventos do Portal.
 */
(function (cfg) {
    "use strict";
    var w = window, d = document;
    if (w.__trielAdvDupThumb) return;
    w.__trielAdvDupThumb = cfg.versao;

    var reported = 0;
    function report(msg) {
        try {
            if (reported++ >= 3) return;
            var u = require.toUrl("DS/TrielAdvancedDuplicate/evento");
            new Image().src = u + (u.indexOf("?") < 0 ? "?" : "&") + "v=" + encodeURIComponent(cfg.versao)
                + "&m=" + encodeURIComponent(String(msg).slice(0, 300));
        } catch (e) { /* sem registro: segue */ }
    }

    var spaceUrl = null, waf = null, pop = null, img = null, cv = null, cap = null, cur = null, timer = null, last = null;
    var cache = {}, orient = {}, failures = 0;
    /* Montagem SOLIDWORKS: a imagem do lote da Dassault sai com o Z para cima; girar -120 graus deixa como no 3DPlay. */
    var ANGLE = -120 * Math.PI / 180;

    function hide() {
        try {
            cur = null;
            if (timer) { clearTimeout(timer); timer = null; }
            if (pop) pop.style.display = "none";
        } catch (e) { /* nada */ }
    }

    function safe(fn) {
        return function () {
            try {
                return fn.apply(this, arguments);
            } catch (e) {
                hide();
                report("erro: " + ((e && e.message) || e));
            }
        };
    }

    function place(ev) {
        if (!pop || !ev) return;
        var x = ev.clientX + 18, y = ev.clientY + 14, pw = pop.offsetWidth, ph = pop.offsetHeight;
        if (x + pw > w.innerWidth - 8) x = Math.max(8, ev.clientX - 18 - pw);
        if (y + ph > w.innerHeight - 8) y = Math.max(8, ev.clientY - 14 - ph);
        pop.style.left = x + "px";
        pop.style.top = y + "px";
    }

    function build() {
        if (pop) return;
        pop = d.createElement("div");
        pop.setAttribute("data-triel", "advanced-duplicate-miniatura");
        pop.style.cssText = "position:fixed;z-index:2147483000;display:none;pointer-events:none;background:#fff;"
            + "border:1px solid #c8c8c8;border-radius:4px;box-shadow:0 4px 14px rgba(0,0,0,.25);padding:6px;"
            + "font:12px Arial,Helvetica,sans-serif;color:#3d3d3d;text-align:center;max-width:" + (cfg.largura + 14) + "px";
        img = d.createElement("img");
        img.style.cssText = "display:block;margin:0 auto 4px;max-width:" + cfg.largura + "px;max-height:"
            + Math.round(cfg.largura * 0.75) + "px";
        cv = d.createElement("canvas");
        /* resolucao real da tela (monitor com escala): sem isso o navegador amplia o canvas e borra */
        var dpr = Math.max(1, Math.min(3, w.devicePixelRatio || 1));
        cv.width = Math.round(cfg.largura * dpr);
        cv.height = Math.round(cfg.largura * 0.75 * dpr);
        cv.style.cssText = "display:none;margin:0 auto 4px;width:" + cfg.largura + "px;height:"
            + Math.round(cfg.largura * 0.75) + "px";
        cap = d.createElement("div");
        cap.style.cssText = "white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
        pop.appendChild(img);
        pop.appendChild(cv);
        pop.appendChild(cap);
        (d.body || d.documentElement).appendChild(pop);
    }

    /** URL da imagem (servico da propria Dassault, o mesmo do Comparador); null = sem miniatura. */
    function thumb(pid) {
        if (!cache[pid]) {
            cache[pid] = new Promise(function (ok) {
                waf.authenticatedRequest(spaceUrl + "/resources/compare/thumbnailUrl/" + encodeURIComponent(pid), {
                    method: "GET",
                    type: "text",
                    timeout: cfg.timeoutMs,
                    onComplete: function (r) {
                        r = String(r || "").trim();
                        if (r && !/^https?:\/\//.test(r)) r = /^\//.test(r) ? spaceUrl + r : null;
                        ok(r || null);
                    },
                    onFailure: function (e) {
                        delete cache[pid];
                        if (failures++ === 0) report("servico de miniatura falhou: " + ((e && e.message) || e));
                        ok(null);
                    },
                    onTimeout: function () {
                        delete cache[pid];
                        if (failures++ === 0) report("servico de miniatura sem resposta em " + cfg.timeoutMs + " ms");
                        ok(null);
                    }
                });
            });
        }
        return cache[pid];
    }

    /** O item e uma montagem SOLIDWORKS (a imagem precisa girar)? Pergunta ao plugin no 3DSpace; falha = nao gira. */
    function mustRotate(pid) {
        if (!cfg.girar) return Promise.resolve(false);
        if (!orient[pid]) {
            orient[pid] = new Promise(function (ok) {
                waf.authenticatedRequest(spaceUrl + "/webapps/TrielAdvancedDuplicate/orientacao?pid=" + encodeURIComponent(pid), {
                    method: "GET",
                    type: "json",
                    timeout: cfg.timeoutMs,
                    onComplete: function (r) {
                        try {
                            if (typeof r === "string") r = JSON.parse(r);
                            ok(!!(r && r.girar === true));
                        } catch (e) {
                            ok(false);
                        }
                    },
                    onFailure: function () { delete orient[pid]; ok(false); },
                    onTimeout: function () { delete orient[pid]; ok(false); }
                });
            });
        }
        return orient[pid];
    }

    /**
     * Desenha a imagem girada no canvas do balao: gira em torno do centro, recorta o que nao e fundo branco (quando o
     * navegador deixa ler os pixels) e reenquadra no tamanho do balao. Sem leitura de pixels, enquadra a imagem girada
     * inteira. done(true) = desenhou.
     */
    function drawRotated(url, done) {
        function paint(im, readable) {
            var W = im.naturalWidth || im.width, H = im.naturalHeight || im.height;
            var S = Math.ceil(Math.sqrt(W * W + H * H));
            var c = d.createElement("canvas");
            c.width = S;
            c.height = S;
            var g = c.getContext("2d");
            g.fillStyle = "#fff";
            g.fillRect(0, 0, S, S);
            g.translate(S / 2, S / 2);
            g.rotate(ANGLE);
            g.drawImage(im, -W / 2, -H / 2);
            var x0 = 0, y0 = 0, bw = S, bh = S;
            if (readable) {
                try {
                    var px = g.getImageData(0, 0, S, S).data, a = S, b = S, e = -1, f = -1;
                    for (var y = 0; y < S; y++) {
                        for (var x = 0; x < S; x++) {
                            var i = (y * S + x) * 4;
                            if (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245) {
                                if (x < a) a = x;
                                if (x > e) e = x;
                                if (y < b) b = y;
                                if (y > f) f = y;
                            }
                        }
                    }
                    if (e >= a && f >= b) { x0 = a; y0 = b; bw = e - a + 1; bh = f - b + 1; }
                } catch (err) { /* pixels protegidos: enquadra a imagem inteira */ }
            }
            /*
             * A imagem do 3DX tem so 144x108: ampliar alem do que o balao ja fazia sem girar (largura / 144) so borra.
             * Por isso o recorte do fundo branco nao aproxima a imagem mais do que isso.
             */
            var CW = cv.width, CH = cv.height, maxK = CW / W;
            var k = Math.min(CW * 0.92 / bw, CH * 0.92 / bh, maxK);
            var o = cv.getContext("2d");
            o.setTransform(1, 0, 0, 1, 0, 0);
            o.fillStyle = "#fff";
            o.fillRect(0, 0, CW, CH);
            o.imageSmoothingQuality = "high";
            o.drawImage(c, x0, y0, bw, bh, (CW - bw * k) / 2, (CH - bh * k) / 2, bw * k, bh * k);
            done(true);
        }
        var im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = safe(function () { paint(im, true); });
        im.onerror = function () { // servidor de arquivos sem CORS: carrega sem leitura de pixels
            var im2 = new Image();
            im2.onload = safe(function () { paint(im2, false); });
            im2.onerror = function () { done(false); };
            im2.src = url;
        };
        im.src = url;
    }

    function show(pid, label) {
        Promise.all([thumb(pid), mustRotate(pid)]).then(safe(function (r) {
            var url = r[0], rotate = r[1];
            if (cur !== pid || !url) {
                if (cur === pid) hide();
                return;
            }
            build();
            cap.textContent = label || "";
            if (rotate) {
                drawRotated(url, safe(function (okDraw) {
                    if (cur !== pid) return;
                    if (!okDraw) { hide(); return; }
                    img.style.display = "none";
                    cv.style.display = "block";
                    pop.style.display = "block";
                    place(last);
                }));
                return;
            }
            cv.style.display = "none";
            img.style.display = "block";
            img.onload = safe(function () {
                if (cur !== pid) return;
                pop.style.display = "block";
                place(last);
            });
            img.onerror = function () { if (cur === pid) hide(); };
            img.src = url;
        }));
    }

    /** Grade da janela de duplicacao (WUX DataGridView); outras grades da pagina nao sao tocadas. */
    function grid(el) {
        var g = el && el.closest && el.closest(".assemblyTreeListContainer .wux-layouts-datagridview");
        return g && g.dsModel && g.getAttribute("wux-identifier") === "duplicate" ? g : null;
    }

    // ---------------------------------------------------------------- janela maior e coluna Descricao (0.4.0)

    function findGrid() {
        var list = d.querySelectorAll(".assemblyTreeListContainer .wux-layouts-datagridview");
        for (var i = 0; i < list.length; i++) {
            var g = list[i];
            if (g.dsModel && g.getAttribute("wux-identifier") === "duplicate") return g;
        }
        return null;
    }

    /**
     * Aumenta a janela de duplicacao para larguraJanela% x alturaJanela% do widget, centralizada. A janela e um painel
     * modal do widget (.command_dialog .dupDlg, com width/height/max-* fixos no style) e o corpo (.modal-body) tem altura
     * fixa calculada na abertura: os dois mudam juntos, mantendo a folga do titulo e dos botoes. Ela nao sai do widget
     * (iframe): com o widget maximizado fica maior. Refaz quando o widget muda de tamanho.
     */
    function resizeWindow(g) {
        if (!(cfg.larguraJanela > 0) || !(cfg.alturaJanela > 0)) return;
        var dlg = g.closest(".command_dialog") || g.closest(".modal-root");
        if (!dlg) return;
        var body = dlg.querySelector(".modal-body"), content = dlg.querySelector(".modal-content") || dlg;
        var overhead = body ? Math.max(0, content.getBoundingClientRect().height - body.getBoundingClientRect().height) : 0;
        var busy = false, timer2 = null;
        function apply() {
            if (busy || !dlg.isConnected) return;
            var W = Math.round(w.innerWidth * cfg.larguraJanela / 100), H = Math.round(w.innerHeight * cfg.alturaJanela / 100);
            var r = dlg.getBoundingClientRect();
            if (Math.abs(r.width - W) < 3 && Math.abs(r.height - H) < 3) return;
            busy = true;
            try {
                var st = dlg.style;
                st.maxWidth = W + "px";
                st.maxHeight = H + "px";
                st.width = W + "px";
                st.height = H + "px";
                st.left = Math.max(0, Math.round((w.innerWidth - W) / 2)) + "px";
                st.top = Math.max(0, Math.round((w.innerHeight - H) / 2)) + "px";
                if (body) {
                    body.style.maxHeight = "none";
                    body.style.maxWidth = "none";
                    body.style.height = Math.max(100, H - overhead) + "px";
                }
                try { w.dispatchEvent(new Event("resize")); } catch (e) { /* navegador antigo */ }
            } finally {
                busy = false;
            }
        }
        apply();
        function onResize() {
            if (busy) return;
            if (!dlg.isConnected) { w.removeEventListener("resize", onResize); return; }
            if (timer2) clearTimeout(timer2);
            timer2 = setTimeout(safe(apply), 150); // depois do ajuste da propria Dassault
        }
        w.addEventListener("resize", onResize);
    }

    /** Coluna "Descricao" no fim da grade, com a descricao de cada item (pedida ao plugin numa ida so). */
    function addDescriptions(dgv, td, nodes) {
        var cols = dgv.columns;
        if (!cols || !cols.length) return;
        for (var i = 0; i < cols.length; i++) if (cols[i] && cols[i].dataIndex === "trielDescricao") return;
        var seen = {}, list = [];
        nodes.forEach(function (n) {
            var p = n.options && n.options.physicalId;
            if (p && !seen[p]) { seen[p] = 1; list.push(p); }
        });
        if (!list.length) return;
        waf.authenticatedRequest(spaceUrl + "/webapps/TrielAdvancedDuplicate/descricoes", {
            method: "POST",
            type: "json",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            data: "ids=" + encodeURIComponent(list.join(",")),
            timeout: 60000,
            onComplete: safe(function (map) {
                if (typeof map === "string") map = JSON.parse(map);
                if (!map) return;
                var now = dgv.columns || cols;
                for (var j = 0; j < now.length; j++) if (now[j] && now[j].dataIndex === "trielDescricao") return;
                /*
                 * logo depois do Titulo (coluna "tree"); sem ela, no fim. O Titulo vem com largura "auto" (fica com a
                 * sobra da grade, calculada quando as colunas mudam): com a janela ja grande ele ocupava quase tudo.
                 * Por isso o Titulo fica com largura fixa e a sobra vai para a Descricao.
                 */
                var nc = now.slice(), at = nc.length;
                for (var k = 0; k < nc.length; k++) {
                    if (nc[k] && nc[k].dataIndex === "tree") {
                        at = k + 1;
                        if (nc[k].width === "auto" || !(nc[k].width > 0)) nc[k].width = 260;
                        break;
                    }
                }
                nc.splice(at, 0, { text: "Descrição", dataIndex: "trielDescricao", width: "auto", sortableFlag: true,
                    editableFlag: false, typeRepresentation: "string" });
                dgv.columns = nc;
                td.prepareUpdate();
                try {
                    nodes.forEach(function (n) {
                        var p = n.options && n.options.physicalId, v = p && map[String(p).toUpperCase()];
                        if (v) n.setAttribute("trielDescricao", v);
                    });
                } finally {
                    td.pushUpdate();
                }
            }),
            onFailure: function (e) { report("descrições: " + ((e && e.message) || e)); },
            onTimeout: function () { report("descrições sem resposta em 60 s"); }
        });
    }

    function enhance(g) {
        resizeWindow(g);
        if (!cfg.descricao) return;
        var dgv = g.dsModel, tries = 0;
        (function wait() {
            var td = dgv.getTreeDocument && dgv.getTreeDocument();
            var nodes = td && td.getAllDescendants ? td.getAllDescendants() : [];
            if (!nodes.length) {
                if (tries++ < 120) setTimeout(safe(wait), 1000);
                return;
            }
            addDescriptions(dgv, td, nodes);
        })();
    }

    /** Acha a janela de duplicacao quando ela aparece (uma vez por janela). */
    function watchWindow() {
        if (!cfg.descricao && !(cfg.larguraJanela > 0)) return;
        var done = typeof WeakSet !== "undefined" ? new WeakSet() : null, pending = false;
        var check = safe(function () {
            var g = findGrid();
            if (!g || (done ? done.has(g) : g.__trielJanela)) return;
            if (done) done.add(g); else g.__trielJanela = 1;
            enhance(g);
        });
        new MutationObserver(function () {
            if (pending) return;
            pending = true;
            setTimeout(function () { pending = false; check(); }, 300);
        }).observe(d.body || d.documentElement, { childList: true, subtree: true });
        check();
    }

    function install() {
        try { watchWindow(); } catch (e) { report("janela: " + ((e && e.message) || e)); }
        d.addEventListener("mouseover", safe(function (ev) {
            var g = grid(ev.target);
            if (!g) {
                if (cur) hide();
                return;
            }
            var ci = g.dsModel.getCellInfosFromHtmlElement(ev.target);
            var o = ci && ci.columnID === 0 && ci.nodeModel && ci.nodeModel.options;
            var pid = o && o.physicalId;
            if (!pid) {
                hide();
                return;
            }
            if (pid === cur) return;
            hide();
            cur = pid;
            last = ev;
            timer = setTimeout(safe(function () { timer = null; show(pid, o.label); }), cfg.atrasoMs);
        }), true);
        d.addEventListener("mousemove", function (ev) {
            last = ev;
            if (pop && pop.style.display === "block") place(ev);
        }, true);
        ["mousedown", "wheel", "keydown"].forEach(function (t) { d.addEventListener(t, hide, true); });
        d.addEventListener("scroll", hide, true);
    }

    function fallbackSpaceUrl() {
        var b = w.dsDefaultWebappsBaseUrl;
        if (typeof b === "string" && b.indexOf("/api/widget/proxy") < 0) {
            var i = b.indexOf("/webapps/");
            if (i > 0) return b.slice(0, i);
        }
        return null;
    }

    try {
        require(["DS/WAFData/WAFData", "DS/i3DXCompassServices/i3DXCompassServices"], safe(function (W, C) {
            waf = W;
            var platform = null;
            try { platform = w.widget && w.widget.getValue && w.widget.getValue("x3dPlatformId"); } catch (e) { /* sem widget */ }
            var done = false;
            function start(u) {
                if (done) return;
                done = true;
                spaceUrl = u ? String(u).replace(/\/+$/, "") : fallbackSpaceUrl();
                if (spaceUrl) install();
                else report("endereco do 3DSpace nao encontrado");
            }
            C.getServiceUrl({
                serviceName: "3DSpace",
                platformId: platform,
                onComplete: safe(function (u) {
                    if (typeof u === "string") return start(u);
                    if (u && u.length) {
                        for (var i = 0; i < u.length; i++) if (u[i] && u[i].platformId === platform) return start(u[i].url);
                        return start(u[0] && u[0].url);
                    }
                    start(null);
                }),
                onFailure: function () { start(null); }
            });
            setTimeout(function () { start(null); }, 15000);
        }), function (e) { report("modulos do 3DX: " + ((e && e.message) || e)); });
    } catch (e) {
        report("inicio: " + ((e && e.message) || e));
    }
})(__CFG__);
