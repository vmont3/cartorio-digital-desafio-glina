import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { sha3_512 } from "js-sha3";
import { z } from "zod";
import { CartorioEngine } from "@/lib/store";
import { DEMO_ACTORS } from "@/lib/authorization";
import { anchorHashOnChain, chainStatus, type AnchorProof } from "@/lib/evm";
import { readRecord, writeRecord, withLease } from "@/lib/persistence";
import { getCaseRequirements, JURISDICTION_RULES } from "@/lib/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type State = { snapshot: ReturnType<CartorioEngine["snapshot"]>; proofs: Record<string, AnchorProof>; receipts: Record<string, AnchorProof>; createdAt: number };
const row = z.object({ syntheticCode: z.string().min(1).max(32), displayName: z.string().min(1).max(80), basisPoints: z.number().int().positive().max(10000), jurisdiction: z.enum(["JURISDICAO_A", "JURISDICAO_B"]).optional() });
const input = z.object({
  action: z.enum(["report", "evidence", "witness1", "witness2", "witness3", "review", "reject", "contest", "resolveContest", "execute", "replace", "create", "reset"]),
  caseId: z.string().max(80).optional(), version: z.number().int().optional(),
  role: z.enum(["TITULAR", "BENEFICIARIO", "TESTEMUNHA_1", "TESTEMUNHA_2", "TESTEMUNHA_3", "ANALISTA", "EXECUTOR", "AUDITOR"]),
  hash: z.string().regex(/^[a-f0-9]{128}$/).optional(), note: z.string().max(500).optional(),
  resolution: z.enum(["DISMISSED", "UPHELD"]).optional(),
  docType: z.enum(["COMPROVACAO_VINCULO", "TERMO_CONFERENCIA"]).optional(),
  destination: z.enum(["PORTABILIDADE", "RESGATE"]).optional(), beneficiaries: z.array(row).min(1).max(10).optional(),
  familyLabel: z.string().min(1).max(80).optional(), jurisdiction: z.enum(["JURISDICAO_A", "JURISDICAO_B"]).optional(), totalQuotas: z.number().int().min(1).max(1000000).optional(),
});
function fresh(): State {
  const engine = new CartorioEngine();
  const snapshot = engine.snapshot();
  snapshot.auditLogs = [];
  for (const c of snapshot.cases) {
    c.state = "INDICACAO_ATIVA";
    c.lockVersion = 1;
    delete c.eventReportedAt;
    delete c.analystReview;
    delete c.contestation;
    delete c.execution;
    c.evidences = [];
    c.witnessConfirmations = [];
    c.familyLabel = c.jurisdiction === "JURISDICAO_A" ? "Família Oliveira · País Aurora (fictício)" : "Família Silva · País Boreal (fictício)";
  }
  return { snapshot, proofs: {}, receipts: {}, createdAt: Date.now() };
}
function normalizeStoredState(state: State): boolean {
  let changed = false;
  for (const c of state.snapshot.cases) {
    for (const beneficiary of c.beneficiaries) {
      if (!beneficiary.jurisdiction) { beneficiary.jurisdiction = c.jurisdiction; changed = true; }
    }
    for (const version of c.previousVersions) {
      for (const beneficiary of version.beneficiaries) {
        if (!beneficiary.jurisdiction) { beneficiary.jurisdiction = c.jurisdiction; changed = true; }
      }
    }
    if (c.contestation) {
      const contestation = c.contestation;
      const requirements = getCaseRequirements(c);
      const startedAt = Date.parse(c.eventReportedAt || contestation.contestedAt);
      if (!contestation.status) { contestation.status = "OPEN"; changed = true; }
      if (!contestation.deadlineAt) { contestation.deadlineAt = new Date(startedAt + requirements.contestationWindowHours * 60 * 60 * 1000).toISOString(); changed = true; }
      if (!contestation.stateBeforeContest) {
        const witnessCount = new Set(c.witnessConfirmations.map(witness => witness.witnessActorId)).size;
        contestation.stateBeforeContest = witnessCount >= requirements.requiredIndependentConfirmations
          ? requirements.requiresHumanAnalystReview && c.analystReview?.decision !== "APPROVED" ? "AGUARDANDO_REVISAO_HUMANA" : "APROVADO_EXECUCAO"
          : witnessCount > 0 ? "EM_CONFERENCIA" : c.eventReportedAt ? "EVENTO_COMUNICADO" : "INDICACAO_ATIVA";
        changed = true;
      }
    }
  }
  return changed;
}
function publicState(state: State) { return { cases: state.snapshot.cases, audit: state.snapshot.auditLogs, proofs: state.proofs, receipts: state.receipts }; }
async function handle(req: NextRequest) {
  const supplied = req.cookies.get("cartorio-session")?.value;
  const session = supplied && /^[a-f0-9-]{36}$/.test(supplied) ? supplied : randomUUID();
  const key = `session-${session}`;
  let response: NextResponse;
  let chainWarning = "";
  try {
    if (req.method === "POST" && req.headers.get("origin") && req.headers.get("origin") !== req.nextUrl.origin) throw new Error("ORIGIN: Atualize a página e tente novamente.");
    response = await withLease(key, async () => {
      let saved = await readRecord<State>(key);
      let state = saved?.value || fresh();
      let etag = saved?.etag;
      const migrated = normalizeStoredState(state);
      const engine = new CartorioEngine();
      engine.restore(state.snapshot);
      if (req.method === "POST") {
        if (Number(req.headers.get("content-length") || 0) > 20000) throw new Error("INVALID_INPUT: Solicitação muito grande.");
        const body = input.parse(await req.json());
        const previousAuditCount = state.snapshot.auditLogs.length;
        if (body.action === "reset") {
          state = fresh();
          // Retain confirmed proofs for reproducibility; reset only the journey.
          state.proofs = saved?.value.proofs || {};
          state.receipts = {};
        } else {
          const actor = DEMO_ACTORS[body.role];
          const c = engine.getCase(body.caseId || "");
          if (body.action !== "create" && !c) throw new Error("CASE_NOT_FOUND");
          if (c && body.version !== c.lockVersion) throw new Error("CONCURRENCY_CONFLICT: O caso mudou. Atualize para continuar.");
          const id = c?.id || "";
          try {
          switch (body.action) {
            case "report": engine.reportEvent(actor, id); break;
            case "create":
              if (engine.listCases().length >= 5) throw new Error("SESSION_LIMIT: Limite de cinco casos por demonstração.");
              engine.createCase(actor, { familyLabel: body.familyLabel || "Família fictícia", jurisdiction: body.jurisdiction || "JURISDICAO_A", totalQuotas: body.totalQuotas || 10, quotaUnitValueBrl: 750, beneficiaries: body.beneficiaries || [] }); break;
            case "replace": engine.updateOrRevokeIndication(actor, id, body.beneficiaries || [], body.version); break;
            case "evidence": {
              if (!c!.eventReportedAt) throw new Error("EVENT_REQUIRED: Comunique o evento antes de apresentar a evidência.");
              const docType = body.docType || "COMPROVACAO_VINCULO";
              if (c!.evidences.some(e => e.docType === docType)) throw new Error("EVIDENCE_LOCKED: Esse tipo de evidência já foi registrado.");
              const hash = body.hash || sha3_512(`COMPROVANTE FICTICIO|${docType}|${session}|${id}|${c!.instructionVersion}`);
              engine.submitEvidence(actor, id, { docType, fileName: `documento-ficticio-${docType.toLowerCase()}`, sha3_512: hash });
              try {
                const applicable = getCaseRequirements(c!);
                const proof = await anchorHashOnChain({ documentHash: hash, caseId: `DEMO-${session}-${id}`, ruleVersion: applicable.ruleVersions.map(item => `${item.jurisdiction}:${item.version}`).join("+"), destination: "EVIDENCE" });
                engine.attachEvidenceAnchor(id, hash, proof.txHash);
                state.proofs[id] = proof;
              } catch {
                chainWarning = `${docType} registrada no histórico; Sepolia não confirmou uma transação.`;
              }
              break;
            }
            case "witness1": case "witness2": case "witness3":
              if (!c!.eventReportedAt) throw new Error("EVENT_REQUIRED: Comunique o evento antes das confirmações.");
              if (!getCaseRequirements(c!).requiredEvidenceTypes.every(type => c!.evidences.some(e => e.docType === type))) throw new Error("EVIDENCE_REQUIRED: Registre todos os documentos exigidos pelas jurisdições aplicáveis.");
              engine.confirmAsWitness(actor, id, body.version); break;
            case "review": case "reject": engine.analystReview(actor, id, body.action === "review" ? "APPROVED" : "REJECTED", body.note || ""); break;
            case "contest": engine.contestCase(actor, id, body.note || "Contestação fictícia para avaliação."); break;
            case "resolveContest": engine.resolveContestation(actor, id, body.resolution || "UPHELD", body.note || ""); break;
            case "execute": {
              if (!c!.evidences.length) throw new Error("EVIDENCE_REQUIRED");
              engine.executeSuccession(actor, id, body.destination || "PORTABILIDADE", `execute-${session}-${id}`, body.version);
              const applicable = getCaseRequirements(c!);
              const hash = sha3_512(JSON.stringify({ caseId: id, instructionVersion: c!.instructionVersion, jurisdiction: c!.jurisdiction, applicableRequirements: applicable, rules: applicable.jurisdictions.map(code => JURISDICTION_RULES[code]), beneficiaries: c!.beneficiaries.map(({ syntheticCode, jurisdiction, basisPoints }) => ({ syntheticCode, jurisdiction: jurisdiction || c!.jurisdiction, basisPoints })), evidenceHashes: c!.evidences.map(e => e.sha3_512).sort(), witnesses: c!.witnessConfirmations.map(w => w.witnessActorId).sort(), analystReview: c!.analystReview ? { decision: c!.analystReview.decision } : null, contestation: c!.contestation ? { contestedAt: c!.contestation.contestedAt, deadlineAt: c!.contestation.deadlineAt, status: c!.contestation.status, resolvedAt: c!.contestation.resolvedAt } : null, destination: c!.execution!.destination, gross: c!.execution!.grossAmountBrl, penalty: c!.execution!.penaltyBrl, net: c!.execution!.netAmountBrl }));
              try {
                state.receipts[id] = await anchorHashOnChain({ documentHash: hash, caseId: `DEMO-${session}-${id}`, ruleVersion: applicable.ruleVersions.map(item => `${item.jurisdiction}:${item.version}`).join("+"), destination: c!.execution!.destination });
              } catch {
                chainWarning = "Decisão simulada e auditada na demonstração; Sepolia não confirmou uma transação.";
              }
              break;
            }
          }
          } catch (error) {
            state.snapshot = engine.snapshot();
            if (state.snapshot.auditLogs.length > previousAuditCount) await writeRecord(key, { ...state, snapshot: state.snapshot }, etag);
            throw error;
          }
          state.snapshot = engine.snapshot();
          etag = await writeRecord(key, state, etag);
        }
      } else if (!saved || migrated) {
        etag = await writeRecord(key, state, etag);
      }
      const network = req.method === "GET" ? await chainStatus().catch((error: unknown) => {
        const failure = error as { name?: unknown; code?: unknown; cause?: { code?: unknown; name?: unknown }; status?: unknown };
        console.error("Sepolia status check failed", {
          name: typeof failure?.name === "string" ? failure.name : "UnknownError",
          message: error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[RPC endpoint]").replace(/0x[0-9a-f]{64}/gi, "[redacted]").slice(0, 500) : "Unknown failure",
          code: typeof failure?.code === "string" ? failure.code : undefined,
          causeName: typeof failure?.cause?.name === "string" ? failure.cause.name : undefined,
          causeCode: typeof failure?.cause?.code === "string" ? failure.cause.code : undefined,
          status: typeof failure?.status === "number" ? failure.status : undefined,
        });
        return { ready: false, configured: true, network: "Ethereum Sepolia" };
      }) : undefined;
      return NextResponse.json({ success: true, ...publicState(state), network, chainWarning }, { headers: { "Cache-Control": "no-store" } });
    });
  } catch (error) {
    const detail = error instanceof z.ZodError ? "INVALID_INPUT: Confira os campos informados." : error instanceof Error ? error.message.split("\n")[0] : "Falha ao processar a operação.";
    const safe = detail.length < 300 ? detail : "NETWORK_ERROR: A rede não respondeu. Aguarde e tente novamente; nenhum resultado foi confirmado na interface.";
    response = NextResponse.json({ success: false, error: safe }, { status: /CONCURRENCY|already exists|precondition/i.test(safe) ? 409 : 400 });
  }
  response.cookies.set("cartorio-session", session, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", maxAge: 86400 * 7, path: "/" });
  return response;
}
export const GET = handle;
export const POST = handle;
