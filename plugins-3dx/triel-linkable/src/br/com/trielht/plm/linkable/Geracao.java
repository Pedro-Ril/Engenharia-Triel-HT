package br.com.trielht.plm.linkable;

import br.com.trielht.plm.core.Core;
import br.com.trielht.plm.core.Mx;

import com.dassault_systemes.derivedoutput.derivedoutputrules.utils.DerivedOutputRule;
import com.dassault_systemes.dojobservices.ENODOJobSelectedBO;
import com.dassault_systemes.dojobservices.PLMDOJobKeyAttributes;
import com.dassault_systemes.dojobservices.PLMDerivedFormatJobServices;
import com.dassault_systemes.donavservices.ENODOJobCompletionServices;

import matrix.db.Context;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Pedido do linkable ao conversor, pelo MESMO caminho do botao "Gerar" das Saidas derivadas (07/12/2026, dev-plm):
 * POST /resources/PLMDerivedOutputWSAPI/derivedoutput_services/expandAndCreateJobs ->
 * ENODOWebServiceExpdCreateJobs.createJobFromBaseObjects/createJobFromInfo -> PLMDerivedFormatJobServices. Lido no
 * bytecode da R2026x e reproduzido aqui passo a passo:
 * 1. ENODOJobCompletionServices.getRepresentation(produto) -> {physicalid da representacao: tipo};
 * 2. origem do CAD (XCADRepExtension.V_CADFileOrigin) e formato de entrada (getSourceFormat, ex.: SLDPRT);
 * 3. regra "ondemand" com alvo ExactGeometry (a mesma que a janela "Gerar saida derivada" lista);
 * 4. familia (SOLIDWORKS com configuracoes): o objeto do job vira a familia CAD (GetModelIdentifier) e as
 *    configuracoes entram como objetos da familia (GetFamilyIds) -- um job por familia, como o botao faz;
 * 5. createPLMDOJobKeyAttributes + createDerivedFormatJobs (a Dassault grava o ENODerivedOutputJob).
 * Nada e gravado a mao. A createApplicableJobs da Dassault nao serve: recusa SOLIDWORKS ("Family data not supported").
 */
final class Geracao {

    static final String TARGET = "ExactGeometry";
    static final String ACTION = "ondemand";

    /** O que seria pedido (Simulacao) / o que foi pedido (Ativo). */
    static final class Plano {
        String repPid;
        String repType;
        String cad;
        String source;
        String ruleId;
        boolean family;
        String objectId;
        String objectType;
        final Map<String, String> familyObjects = new LinkedHashMap<>();
        String jobName;
        String status;

        String describe() {
            return "objeto " + objectType + " " + objectId + "; origem " + cad + "/" + source + "; regra " + ruleId
                    + (family ? "; família com " + familyObjects.size() + " configuração(ões)" : "");
        }
    }

    private Geracao() {
    }

    /** Monta o pedido (sem gravar nada). */
    static Plano plan(Context ctx, String productPid) throws Exception {
        ENODOJobCompletionServices svc = new ENODOJobCompletionServices(ctx);
        PLMDerivedFormatJobServices jobSvc = new PLMDerivedFormatJobServices(ctx);
        Plano p = new Plano();
        Map<String, String> reps = svc.getRepresentation(productPid);
        if (reps != null) {
            for (Map.Entry<String, String> e : reps.entrySet()) {
                if (e.getKey() != null && e.getValue() != null) {
                    p.repPid = e.getKey();
                    p.repType = e.getValue();
                    break;
                }
            }
        }
        if (p.repPid == null) throw new IllegalStateException("produto " + productPid + " sem representação 3D");
        String[] f = Core.split(Mx.mql(ctx, "print bus $1 select $2 dump $3", p.repPid,
                "attribute[XCADRepExtension.V_CADFileOrigin]", Core.SEP), -1);
        p.cad = f.length > 0 && !f[0].isBlank() ? f[0].trim() : "3DEXPERIENCE";
        p.source = svc.getSourceFormat(p.repPid);
        DerivedOutputRule rule = rule(jobSvc, p.cad, p.source);
        if (rule == null) {
            throw new IllegalStateException("nenhuma regra '" + ACTION + "' de " + p.cad + "/" + p.source + " para "
                    + TARGET + " (conferir DerivedOutputGenerationRules)");
        }
        p.ruleId = rule.getRuleId();
        p.objectId = p.repPid;
        p.objectType = p.repType;
        p.family = ENODOJobCompletionServices.lstFamilyCADOrigin.contains(p.cad.toUpperCase())
                && svc.IsPartOfFamily(p.repPid);
        if (p.family) {
            Map<String, String> model = svc.GetModelIdentifier(p.repPid);
            if (model != null && !model.isEmpty()) {
                Map.Entry<String, String> e = model.entrySet().iterator().next();
                p.objectId = e.getKey();
                p.objectType = e.getValue();
            }
            // GetFamilyIds le from[XCADItem] do MODELO (familia CAD). Na 0.1.0 recebia o 3DShape: a Dassault dava
            // NullPointerException por dentro, devolvia a lista vazia e o job saia com "inputs":[] (falha na hora).
            Map<String, String> ids = svc.GetFamilyIds(p.objectId);
            if (ids != null) p.familyObjects.putAll(ids);
            if (p.familyObjects.isEmpty()) {
                throw new IllegalStateException("família " + p.objectId + " sem configurações (from[XCADItem] vazio):"
                        + " o job sairia sem entradas e falharia");
            }
        }
        return p;
    }

    /** Cria o job no conversor (Ativo). Devolve o plano com o nome do job e o status da Dassault. */
    static Plano create(Context ctx, String productPid) throws Exception {
        Plano p = plan(ctx, productPid);
        PLMDerivedFormatJobServices jobSvc = new PLMDerivedFormatJobServices(ctx);
        ENODOJobSelectedBO bo = new ENODOJobSelectedBO(p.objectType, p.objectId, 50);
        PLMDOJobKeyAttributes ka = jobSvc.createPLMDOJobKeyAttributes(bo, p.ruleId, "");
        ka.setSource(p.source);
        ka.setTarget(TARGET);
        ka.setCategory(p.cad);
        ka.setRuleId(p.ruleId);
        for (Map.Entry<String, String> e : p.familyObjects.entrySet()) ka.addMapFamilyObjects(e.getValue(), e.getKey());
        Map<String, Object> res = jobSvc.createDerivedFormatJobs(ctx, List.of(ka));
        p.status = res == null ? null : String.valueOf(res.get("status"));
        Object names = res == null ? null : res.get("successJobNames");
        p.jobName = names == null ? null : String.valueOf(names).trim();
        if (p.jobName != null && (p.jobName.isEmpty() || "null".equals(p.jobName))) p.jobName = null;
        return p;
    }

    private static DerivedOutputRule rule(PLMDerivedFormatJobServices jobSvc, String cad, String source) {
        List<DerivedOutputRule> rules = jobSvc.getApplicableRules(cad, ACTION, source);
        if (rules == null) return null;
        for (DerivedOutputRule r : rules) {
            if (TARGET.equalsIgnoreCase(r.getTarget())) return r;
        }
        return null;
    }

    // ------------------------------------------------------------------ fila do conversor (ENODerivedOutputJob)

    /** Jobs de linkable ainda nao concluidos (fila do conversor, todos os usuarios). */
    static int queueSize(Context ctx) throws Exception {
        String out = Mx.mql(ctx, "eval expr $1 on temp query bus $2 $3 $4 where $5", "count TRUE",
                "ENODerivedOutputJob", "*", "*", "current != Completed && attribute[ENOJobTarget] == " + TARGET);
        try {
            return Integer.parseInt(out.trim());
        } catch (NumberFormatException e) {
            throw new IllegalStateException("contagem da fila do conversor ilegível: " + Core.cut(out, 200));
        }
    }

    /** Job de linkable ainda nao concluido desta familia (nome DOJob_<familia>_<rev>_*), ou null. */
    static String pendingJob(Context ctx, String familyName, String familyRev) throws Exception {
        String out = Mx.mql(ctx, "temp query bus $1 $2 $3 where $4 select $5 dump $6", "ENODerivedOutputJob",
                "DOJob_" + familyName + "_" + familyRev + "_*", "*",
                "current != Completed && attribute[ENOJobTarget] == " + TARGET, "originated", Core.SEP);
        for (String line : Core.lines(out)) {
            String[] f = line.split(java.util.regex.Pattern.quote(Core.SEP), -1);
            if (f.length >= 2) return f[1];
        }
        return null;
    }

    /** Situacao de um job: [current, ENOJobStatus, executor, mensagem de erro, horas desde a criacao] ou null. */
    static String[] jobStatus(Context ctx, String jobName) throws Exception {
        String out = Mx.mql(ctx, "temp query bus $1 $2 $3 select $4 $5 $6 $7 $8 dump $9", "ENODerivedOutputJob",
                jobName, "*", "current", "attribute[ENOJobStatus]", "attribute[ENOJobExecutor]",
                "attribute[Error Message]", "originated", Core.SEP);
        for (String line : Core.lines(out)) {
            String[] f = line.split(java.util.regex.Pattern.quote(Core.SEP), -1);
            if (f.length < 8) continue;
            long hours = 0;
            try {
                java.time.LocalDateTime o = java.time.LocalDateTime.parse(f[7].trim(), Busca.MQL_DATE_IN);
                hours = java.time.Duration.between(o, java.time.LocalDateTime.now()).toHours();
            } catch (Exception ignored) {
                // data em outro formato: sem prazo
            }
            return new String[] {f[3], f[4], f[5], f[6], String.valueOf(hours)};
        }
        return null;
    }
}
