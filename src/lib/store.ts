import crypto from "crypto";
import { sha3_512 } from "js-sha3";
import { ActorContext, ActionName, checkAuthorization } from "./authorization";
import { evaluateCaseDecision, getCaseRequirements, JURISDICTION_RULES, simulateSettlement, validateBeneficiaries } from "./rules";
import {
  AuditLogEntry,
  BeneficiaryAllocation,
  CaseState,
  DestinationChoice,
  DocumentEvidence,
  JurisdictionCode,
  SuccessionCase,
} from "./types";

function makeInitialSeed(): { cases: SuccessionCase[]; auditLogs: AuditLogEntry[] } {
  const docHashSilva = sha3_512("DOC-FICTICIO-FAMILIA-SILVA-TERMO-V2-2026");
  const docHashOliveira = sha3_512("DOC-FICTICIO-FAMILIA-OLIVEIRA-COMUNICACAO-V1-2026");

  const casoSilva: SuccessionCase = {
    id: "CASO-SILVA-001",
    familyLabel: "Família Silva (Fictícia · País B)",
    jurisdiction: "JURISDICAO_B",
    ruleVersion: JURISDICTION_RULES.JURISDICAO_B.version,
    instructionVersion: 2,
    totalQuotas: 20,
    quotaUnitValueBrl: 750,
    state: "AGUARDANDO_REVISAO_HUMANA",
    lockVersion: 4,
    createdByActorId: "actor-titular-01",
    eventReportedAt: "2026-11-28T10:30:00.000Z",
    beneficiaries: [
      { id: "b1", syntheticCode: "SILVA-01", displayName: "Maria (Fictícia)", basisPoints: 5000 },
      {
        id: "b2",
        syntheticCode: "SILVA-02",
        jurisdiction: "JURISDICAO_A",
        displayName: "João (Fictício · Não sabia que era beneficiário)",
        unawareOfBenefit: true,
        basisPoints: 3000,
      },
      { id: "b3", syntheticCode: "SILVA-03", displayName: "Pedro (Fictício)", basisPoints: 2000 },
    ],
    previousVersions: [
      {
        version: 1,
        revokedAt: "2026-10-12T14:20:00.000Z",
        beneficiaries: [
          { id: "b1-old", syntheticCode: "SILVA-01", displayName: "Maria (Fictícia)", basisPoints: 10000 },
        ],
      },
    ],
    evidences: [
      {
        id: "ev-silva-01",
        docType: "COMPROVACAO_VINCULO",
        fileName: "termo_sucessao_ficticio_silva.txt",
        sha3_512: docHashSilva,
        submittedByActorId: "actor-benef-01",
        submittedAt: "2026-11-28T11:00:00.000Z",
        txHashTestnet: "",
      },
      {
        id: "ev-silva-02",
        docType: "TERMO_CONFERENCIA",
        fileName: "termo_conferencia_ficticio_silva.txt",
        sha3_512: sha3_512("TERMO-CONFERENCIA-FICTICIO-SILVA-V1"),
        submittedByActorId: "actor-benef-01",
        submittedAt: "2026-11-28T11:05:00.000Z",
        txHashTestnet: "",
      },
    ],
    witnessConfirmations: [
      {
        witnessActorId: "actor-witness-01",
        witnessLabel: "Testemunha 1 (Independente)",
        confirmedAt: "2026-11-28T13:15:00.000Z",
        evidenceHash: docHashSilva,
      },
      {
        witnessActorId: "actor-witness-02",
        witnessLabel: "Testemunha 2 (Independente)",
        confirmedAt: "2026-11-28T14:05:00.000Z",
        evidenceHash: docHashSilva,
      },
    ],
  };

  const casoOliveira: SuccessionCase = {
    id: "CASO-OLIVEIRA-002",
    familyLabel: "Família Oliveira (Fictícia · País A)",
    jurisdiction: "JURISDICAO_A",
    ruleVersion: JURISDICTION_RULES.JURISDICAO_A.version,
    instructionVersion: 1,
    totalQuotas: 12,
    quotaUnitValueBrl: 750,
    state: "EM_CONFERENCIA",
    lockVersion: 2,
    createdByActorId: "actor-titular-01",
    eventReportedAt: "2026-11-29T09:00:00.000Z",
    beneficiaries: [
      { id: "o1", syntheticCode: "OLIV-01", displayName: "Clara (Fictícia)", basisPoints: 6000 },
      { id: "o2", syntheticCode: "OLIV-02", displayName: "Lucas (Fictício)", basisPoints: 4000 },
    ],
    previousVersions: [],
    evidences: [
      {
        id: "ev-oliv-01",
        docType: "COMPROVACAO_VINCULO",
        fileName: "comunicacao_evento_ficticia_oliveira.txt",
        sha3_512: docHashOliveira,
        submittedByActorId: "actor-benef-01",
        submittedAt: "2026-11-29T09:30:00.000Z",
        txHashTestnet: "",
      },
    ],
    witnessConfirmations: [
      {
        witnessActorId: "actor-witness-01",
        witnessLabel: "Testemunha 1 (Independente)",
        confirmedAt: "2026-11-29T10:00:00.000Z",
        evidenceHash: docHashOliveira,
      },
    ],
  };

  const initialLogs: AuditLogEntry[] = [
    {
      id: "log-seed-1",
      timestamp: "2026-10-12T14:20:00.000Z",
      caseId: casoSilva.id,
      actorId: "actor-titular-01",
      actorRole: "TITULAR",
      action: "REVOKE_AND_VERSION_INDICATION",
      previousState: "INDICACAO_ATIVA",
      newState: "INDICACAO_ATIVA",
      ruleVersion: casoSilva.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: "VERSION_2_REGISTERED",
    },
    {
      id: "log-seed-2",
      timestamp: "2026-11-28T14:05:00.000Z",
      caseId: casoSilva.id,
      actorId: "actor-witness-02",
      actorRole: "TESTEMUNHA_2",
      action: "CONFIRM_AS_WITNESS",
      previousState: "EM_CONFERENCIA",
      newState: "AGUARDANDO_REVISAO_HUMANA",
      ruleVersion: casoSilva.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: "BLOCKED_BY_REGRA_B_3_PENDING_ANALYST",
    },
  ];

  return { cases: [casoSilva, casoOliveira], auditLogs: initialLogs };
}

// Singleton em memoria para ambiente de demonstracao/testes
export class CartorioEngine {
  private cases: Map<string, SuccessionCase> = new Map();
  private auditLogs: AuditLogEntry[] = [];
  private processedIdempotencyKeys: Set<string> = new Set();

  constructor() {
    this.reset();
  }

  public snapshot() {
    return { cases: this.listCases(), auditLogs: this.auditLogs, keys: [...this.processedIdempotencyKeys] };
  }

  public restore(snapshot: ReturnType<CartorioEngine["snapshot"]>) {
    this.cases = new Map(snapshot.cases.map(c => [c.id, c]));
    this.auditLogs = snapshot.auditLogs;
    this.processedIdempotencyKeys = new Set(snapshot.keys);
  }

  public reportEvent(actor: ActorContext, caseId: string) {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND");
    this.assertAuth(actor, "REPORT_SUCCESSION_EVENT", c.id, c.state, c.ruleVersion);
    if (c.state !== "INDICACAO_ATIVA") throw new Error("INVALID_STATE: Este caso já iniciou a análise.");
    c.state = "EVENTO_COMUNICADO";
    c.eventReportedAt = new Date().toISOString();
    c.lockVersion++;
    this.logEvent({ caseId, actorId: actor.actorId, actorRole: actor.role, action: "REPORT_SUCCESSION_EVENT", previousState: "INDICACAO_ATIVA", newState: c.state, ruleVersion: c.ruleVersion, outcome: "ALLOWED", reasonCode: "EVENT_REPORTED" });
    return c;
  }

  public reset() {
    const seed = makeInitialSeed();
    this.cases = new Map(seed.cases.map((c) => [c.id, c]));
    this.auditLogs = [...seed.auditLogs];
    this.processedIdempotencyKeys = new Set();
  }

  private logEvent(entry: Omit<AuditLogEntry, "id" | "timestamp">) {
    // OWASP Logging: grava apenas metadados estruturados sem PII, tokens ou conteudo documental
    this.auditLogs.unshift({
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    });
  }

  private assertAuth(
    actor: ActorContext,
    action: ActionName,
    caseId: string,
    currentState: CaseState | "NONE",
    ruleVersion: string
  ) {
    const auth = checkAuthorization(actor.role, action);
    if (!auth.allowed) {
      this.logEvent({
        caseId,
        actorId: actor.actorId,
        actorRole: actor.role,
        action,
        previousState: currentState,
        newState: currentState === "NONE" ? "INDICACAO_ATIVA" : currentState,
        ruleVersion,
        outcome: "DENIED",
        reasonCode: auth.code,
      });
      throw new Error(`${auth.code}: ${auth.message}`);
    }
  }

  public listCases(): SuccessionCase[] {
    return Array.from(this.cases.values());
  }

  public getCase(caseId: string): SuccessionCase | undefined {
    return this.cases.get(caseId);
  }

  public findByBeneficiaryCode(code: string): {
    found: boolean;
    caseSummary?: {
      caseId: string;
      familyLabel: string;
      jurisdiction: JurisdictionCode;
      instructionVersion: number;
      hadPreviousRevocation: boolean;
      state: CaseState;
      beneficiaryName: string;
      unawareOfBenefit: boolean;
    };
  } {
    const target = code.trim().toUpperCase();
    for (const c of this.cases.values()) {
      const match = c.beneficiaries.find((b) => b.syntheticCode.toUpperCase() === target);
      if (match) {
        return {
          found: true,
          caseSummary: {
            caseId: c.id,
            familyLabel: c.familyLabel,
            jurisdiction: c.jurisdiction,
            instructionVersion: c.instructionVersion,
            hadPreviousRevocation: c.previousVersions.length > 0,
            state: c.state,
            beneficiaryName: match.displayName,
            unawareOfBenefit: Boolean(match.unawareOfBenefit),
          },
        };
      }
    }
    return { found: false };
  }

  public createCase(
    actor: ActorContext,
    input: {
      familyLabel: string;
      jurisdiction: JurisdictionCode;
      totalQuotas: number;
      quotaUnitValueBrl: number;
      beneficiaries: {
        syntheticCode: string;
        displayName: string;
        basisPoints: number;
        jurisdiction?: JurisdictionCode;
        unawareOfBenefit?: boolean;
      }[];
    }
  ): SuccessionCase {
    const rule = JURISDICTION_RULES[input.jurisdiction];
    if (!rule || !Number.isSafeInteger(input.totalQuotas) || input.totalQuotas <= 0 || input.totalQuotas > 1000000 || !Number.isFinite(input.quotaUnitValueBrl) || input.quotaUnitValueBrl <= 0 || input.quotaUnitValueBrl > 1000000) throw new Error("INVALID_INPUT: Informe jurisdição e valores positivos válidos.");
    this.assertAuth(actor, "CREATE_OR_UPDATE_INDICATION", "NEW", "NONE", rule.version);

    const validation = validateBeneficiaries(input.beneficiaries);
    if (!validation.ok) {
      this.logEvent({
        caseId: "NEW",
        actorId: actor.actorId,
        actorRole: actor.role,
        action: "CREATE_OR_UPDATE_INDICATION",
        previousState: "NONE",
        newState: "INDICACAO_ATIVA",
        ruleVersion: rule.version,
        outcome: "DENIED",
        reasonCode: validation.code,
      });
      throw new Error(`${validation.code}: ${validation.message}`);
    }

    const id = `CASO-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const newCase: SuccessionCase = {
      id,
      familyLabel: input.familyLabel.trim(),
      jurisdiction: input.jurisdiction,
      ruleVersion: rule.version,
      instructionVersion: 1,
      totalQuotas: input.totalQuotas,
      quotaUnitValueBrl: input.quotaUnitValueBrl,
      state: "INDICACAO_ATIVA",
      lockVersion: 1,
      createdByActorId: actor.actorId,
      beneficiaries: input.beneficiaries.map((b, idx) => ({
        id: `ben-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
        syntheticCode: b.syntheticCode.trim().toUpperCase(),
        displayName: b.displayName.trim(),
        jurisdiction: b.jurisdiction || input.jurisdiction,
        basisPoints: b.basisPoints,
        unawareOfBenefit: Boolean(b.unawareOfBenefit),
      })),
      previousVersions: [],
      evidences: [],
      witnessConfirmations: [],
    };

    this.cases.set(id, newCase);
    this.logEvent({
      caseId: id,
      actorId: actor.actorId,
      actorRole: actor.role,
      action: "CREATE_INDICATION",
      previousState: "NONE",
      newState: "INDICACAO_ATIVA",
      ruleVersion: rule.version,
      outcome: "ALLOWED",
      reasonCode: "INDICATION_CREATED_V1",
    });

    return newCase;
  }

  public updateOrRevokeIndication(
    actor: ActorContext,
    caseId: string,
    newBeneficiaries: { syntheticCode: string; displayName: string; basisPoints: number; jurisdiction?: JurisdictionCode }[],
    expectedLockVersion?: number
  ): SuccessionCase {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND: Caso não encontrado.");

    this.assertAuth(actor, "REVOKE_INDICATION", c.id, c.state, c.ruleVersion);

    // Bloqueia alteracao apos inicio da analise/conferencia/execucao
    if (c.state !== "INDICACAO_ATIVA") {
      this.logEvent({
        caseId: c.id,
        actorId: actor.actorId,
        actorRole: actor.role,
        action: "REVOKE_INDICATION",
        previousState: c.state,
        newState: c.state,
        ruleVersion: c.ruleVersion,
        outcome: "DENIED",
        reasonCode: "LOCKED_AFTER_ANALYSIS_STARTED",
      });
      throw new Error(
        "LOCKED_AFTER_ANALYSIS_STARTED: Não é permitido alterar ou revogar beneficiários após o início da análise sucessória."
      );
    }

    if (expectedLockVersion !== undefined && expectedLockVersion !== c.lockVersion) {
      throw new Error("CONCURRENCY_CONFLICT: O caso foi atualizado concorrentemente. Recarregue antes de salvar.");
    }

    const validation = validateBeneficiaries(newBeneficiaries);
    if (!validation.ok) {
      throw new Error(`${validation.code}: ${validation.message}`);
    }

    c.previousVersions.push({
      version: c.instructionVersion,
      revokedAt: new Date().toISOString(),
      beneficiaries: c.beneficiaries,
    });
    c.instructionVersion += 1;
    c.lockVersion += 1;
    c.beneficiaries = newBeneficiaries.map((b, idx) => ({
      id: `ben-v${c.instructionVersion}-${idx + 1}`,
      syntheticCode: b.syntheticCode.trim().toUpperCase(),
      displayName: b.displayName.trim(),
      jurisdiction: b.jurisdiction || c.jurisdiction,
      basisPoints: b.basisPoints,
    }));

    this.logEvent({
      caseId: c.id,
      actorId: actor.actorId,
      actorRole: actor.role,
      action: "REVOKE_AND_REPLACE_INDICATION",
      previousState: "INDICACAO_ATIVA",
      newState: "INDICACAO_ATIVA",
      ruleVersion: c.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: `INDICATION_REPLACED_V${c.instructionVersion}`,
    });

    return c;
  }

  public submitEvidence(
    actor: ActorContext,
    caseId: string,
    input: {
      docType: DocumentEvidence["docType"];
      fileName: string;
      sha3_512: string;
    }
  ): SuccessionCase {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND: Caso não encontrado.");
    this.assertAuth(actor, "UPLOAD_EVIDENCE", c.id, c.state, c.ruleVersion);
    if (["EXECUTADO", "CONTESTADO", "REVOGADA"].includes(c.state)) throw new Error("INVALID_STATE: Este caso não aceita novas evidências.");
    if (!["COMUNICACAO_EVENTO", "COMPROVACAO_VINCULO", "TERMO_CONFERENCIA"].includes(input.docType)) throw new Error("INVALID_DOCUMENT_TYPE");

    if (!/^[0-9a-fA-F]{128}$/.test(input.sha3_512)) {
      throw new Error("INVALID_HASH_FORMAT: O hash deve ser SHA3-512 válido (128 caracteres hexadecimais).");
    }

    const prevState = c.state;
    const evidence: DocumentEvidence = {
      id: `ev-${crypto.randomUUID().slice(0, 8)}`,
      docType: input.docType,
      fileName: input.fileName,
      sha3_512: input.sha3_512.toLowerCase(),
      submittedByActorId: actor.actorId,
      submittedAt: new Date().toISOString(),
      txHashTestnet: "",
    };

    c.evidences.push(evidence);
    if (c.state === "INDICACAO_ATIVA" || c.state === "EVENTO_COMUNICADO") {
      c.state = "EM_CONFERENCIA";
    }
    c.lockVersion += 1;

    this.logEvent({
      caseId: c.id,
      actorId: actor.actorId,
      actorRole: actor.role,
      action: "UPLOAD_EVIDENCE_HASH",
      previousState: prevState,
      newState: c.state,
      ruleVersion: c.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: "EVIDENCE_RECEIVED_PENDING_ANCHOR",
    });

    return c;
  }

  public confirmAsWitness(
    actor: ActorContext,
    caseId: string,
    expectedLockVersion?: number
  ): SuccessionCase {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND: Caso não encontrado.");
    this.assertAuth(actor, "CONFIRM_AS_WITNESS", c.id, c.state, c.ruleVersion);

    if (c.state === "CONTESTADO" || c.state === "EXECUTADO") {
      throw new Error("INVALID_STATE: Não é possível confirmar testemunho em caso contestado ou já executado.");
    }

    if (expectedLockVersion !== undefined && expectedLockVersion !== c.lockVersion) {
      throw new Error("CONCURRENCY_CONFLICT: Estado alterado concorrentemente.");
    }

    const applicable = getCaseRequirements(c);
    const missingEvidence = applicable.requiredEvidenceTypes.filter(type => !c.evidences.some(evidence => evidence.docType === type));
    if (!c.eventReportedAt || missingEvidence.length > 0) {
      const reasonCode = !c.eventReportedAt ? "EVENT_REQUIRED_FOR_WITNESS" : "REQUIRED_CROSS_BORDER_EVIDENCE_MISSING";
      this.logEvent({ caseId: c.id, actorId: actor.actorId, actorRole: actor.role, action: "CONFIRM_AS_WITNESS", previousState: c.state, newState: c.state, ruleVersion: c.ruleVersion, outcome: "DENIED", reasonCode });
      throw new Error(`${reasonCode}: Comunique o evento e apresente todos os documentos aplicaveis.`);
    }

    // Bloqueia testemunha repetida (mesma pessoa nao conta como 2 testemunhas)
    const alreadyConfirmed = c.witnessConfirmations.some(
      (w) => w.witnessActorId === actor.actorId
    );
    if (alreadyConfirmed) {
      this.logEvent({
        caseId: c.id,
        actorId: actor.actorId,
        actorRole: actor.role,
        action: "CONFIRM_AS_WITNESS",
        previousState: c.state,
        newState: c.state,
        ruleVersion: c.ruleVersion,
        outcome: "DENIED",
        reasonCode: "DUPLICATE_WITNESS_BLOCKED",
      });
      throw new Error(
        "DUPLICATE_WITNESS_BLOCKED: A mesma pessoa não pode confirmar duas vezes. São exigidas testemunhas distintas."
      );
    }

    const prevState = c.state;
    const latestHash = c.evidences[c.evidences.length - 1]?.sha3_512 ?? sha3_512(c.id);
    c.witnessConfirmations.push({
      witnessActorId: actor.actorId,
      witnessLabel: actor.label,
      confirmedAt: new Date().toISOString(),
      evidenceHash: latestHash,
    });

    const requirements = getCaseRequirements(c);
    const distinctCount = new Set(c.witnessConfirmations.map((w) => w.witnessActorId)).size;

    if (distinctCount >= requirements.requiredIndependentConfirmations) {
      c.state = requirements.requiresHumanAnalystReview
        ? "AGUARDANDO_REVISAO_HUMANA"
        : "APROVADO_EXECUCAO";
    } else {
      c.state = "EM_CONFERENCIA";
    }
    c.lockVersion += 1;

    this.logEvent({
      caseId: c.id,
      actorId: actor.actorId,
      actorRole: actor.role,
      action: "CONFIRM_AS_WITNESS",
      previousState: prevState,
      newState: c.state,
      ruleVersion: c.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: `WITNESS_CONFIRMED_${distinctCount}_OF_${requirements.requiredIndependentConfirmations}`,
    });

    return c;
  }

  public contestCase(actor: ActorContext, caseId: string, reason: string, now = new Date()): SuccessionCase {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND: Caso não encontrado.");
    this.assertAuth(actor, "CONTEST_CASE", c.id, c.state, c.ruleVersion);

    if (c.state === "EXECUTADO") {
      throw new Error("ALREADY_EXECUTED: Não é possível contestar após execução concluída.");
    }

    if (["REVOGADA", "CONTESTADO"].includes(c.state)) throw new Error("INVALID_STATE: Este caso nÃ£o pode receber nova contestaÃ§Ã£o.");
    if (c.contestation) throw new Error("CONTESTATION_ALREADY_FILED: Este fluxo admite uma contestaÃ§Ã£o por evento para preservar seu histÃ³rico.");
    if (!c.eventReportedAt) throw new Error("EVENT_REQUIRED: Comunique o evento antes do prazo de contestaÃ§Ã£o.");
    const requirements = getCaseRequirements(c);
    const reportedAt = new Date(c.eventReportedAt);
    if (!Number.isFinite(reportedAt.getTime())) throw new Error("INVALID_EVENT_DATE: Data de comunicaÃ§Ã£o invÃ¡lida para calcular o prazo.");
    const deadline = new Date(reportedAt.getTime() + requirements.contestationWindowHours * 60 * 60 * 1000);
    if (now.getTime() > deadline.getTime()) {
      this.logEvent({ caseId: c.id, actorId: actor.actorId, actorRole: actor.role, action: "CONTEST_CASE", previousState: c.state, newState: c.state, ruleVersion: c.ruleVersion, outcome: "DENIED", reasonCode: "CONTESTATION_WINDOW_EXPIRED" });
      throw new Error("CONTESTATION_WINDOW_EXPIRED: O prazo aplicÃ¡vel para contestar jÃ¡ terminou.");
    }

    const prevState = c.state;
    c.state = "CONTESTADO";
    c.contestation = {
      contestedByActorId: actor.actorId,
      reason: reason.trim() || "Contestação registrada no prazo de teste.",
      contestedAt: now.toISOString(),
      deadlineAt: deadline.toISOString(),
      stateBeforeContest: prevState,
      status: "OPEN",
    };
    c.lockVersion += 1;

    this.logEvent({
      caseId: c.id,
      actorId: actor.actorId,
      actorRole: actor.role,
      action: "CONTEST_CASE",
      previousState: prevState,
      newState: "CONTESTADO",
      ruleVersion: c.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: "CASE_BLOCKED_FOR_HUMAN_REVIEW",
    });

    return c;
  }

  public resolveContestation(actor: ActorContext, caseId: string, resolution: "DISMISSED" | "UPHELD", note: string): SuccessionCase {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND: Caso nÃ£o encontrado.");
    this.assertAuth(actor, "RESOLVE_CONTESTATION", c.id, c.state, c.ruleVersion);
    if (c.state !== "CONTESTADO" || c.contestation?.status !== "OPEN") throw new Error("NO_OPEN_CONTESTATION: NÃ£o existe contestaÃ§Ã£o pendente de resoluÃ§Ã£o.");
    if (note.trim().length < 10) throw new Error("INVALID_RESOLUTION: Registre uma fundamentaÃ§Ã£o de pelo menos 10 caracteres.");

    const previousState = c.state;
    c.contestation.status = resolution;
    c.contestation.resolvedByActorId = actor.actorId;
    c.contestation.resolutionNote = note.trim();
    c.contestation.resolvedAt = new Date().toISOString();
    c.state = resolution === "DISMISSED" ? c.contestation.stateBeforeContest : "CONTESTADO";
    c.lockVersion += 1;
    this.logEvent({ caseId: c.id, actorId: actor.actorId, actorRole: actor.role, action: "RESOLVE_CONTESTATION", previousState, newState: c.state, ruleVersion: c.ruleVersion, outcome: "ALLOWED", reasonCode: resolution === "DISMISSED" ? "CONTESTATION_DISMISSED_RESUMED" : "CONTESTATION_UPHELD_BLOCKED" });
    return c;
  }

  public analystReview(
    actor: ActorContext,
    caseId: string,
    decision: "APPROVED" | "REJECTED",
    note: string
  ): SuccessionCase {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND: Caso não encontrado.");
    this.assertAuth(actor, "ANALYST_REVIEW", c.id, c.state, c.ruleVersion);
    if (!["APPROVED", "REJECTED"].includes(decision) || note.trim().length < 10) throw new Error("INVALID_REVIEW: Escreva um parecer de pelo menos 10 caracteres.");

    if (c.state === "CONTESTADO" || c.state === "EXECUTADO") {
      throw new Error("INVALID_STATE: Caso contestado ou executado não pode receber revisão comum.");
    }

    const prevState = c.state;
    c.analystReview = {
      analystActorId: actor.actorId,
      decision,
      note: note.trim() || "Parecer registrado pelo analista.",
      reviewedAt: new Date().toISOString(),
    };

    const evalAfter = evaluateCaseDecision(c);
    c.state =
      decision === "APPROVED" && evalAfter.jurisdictionRuleValid.passed
        ? "APROVADO_EXECUCAO"
        : "AGUARDANDO_REVISAO_HUMANA";
    c.lockVersion += 1;

    this.logEvent({
      caseId: c.id,
      actorId: actor.actorId,
      actorRole: actor.role,
      action: "ANALYST_REVIEW",
      previousState: prevState,
      newState: c.state,
      ruleVersion: c.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: `ANALYST_${decision}`,
    });

    return c;
  }

  public executeSuccession(
    actor: ActorContext,
    caseId: string,
    destination: DestinationChoice,
    idempotencyKey: string,
    expectedLockVersion?: number
  ): SuccessionCase {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND: Caso não encontrado.");
    this.assertAuth(actor, "EXECUTE_SUCCESSION", c.id, c.state, c.ruleVersion);
    if (!["PORTABILIDADE", "RESGATE"].includes(destination)) throw new Error("INVALID_DESTINATION");

    // Idempotencia: se a mesma chave ja executou, retorna o resultado sem duplicar
    if (c.execution && c.execution.idempotencyKey === idempotencyKey) {
      return c;
    }

    // Garantia de no maximo UMA execucao
    if (c.state === "EXECUTADO" || c.execution) {
      this.logEvent({
        caseId: c.id,
        actorId: actor.actorId,
        actorRole: actor.role,
        action: "EXECUTE_SUCCESSION",
        previousState: c.state,
        newState: c.state,
        ruleVersion: c.ruleVersion,
        outcome: "DENIED",
        reasonCode: "DOUBLE_EXECUTION_PREVENTED",
      });
      throw new Error("DOUBLE_EXECUTION_PREVENTED: Este caso já foi executado uma vez.");
    }

    if (expectedLockVersion !== undefined && expectedLockVersion !== c.lockVersion) {
      throw new Error("CONCURRENCY_CONFLICT: O estado do caso mudou antes da execução.");
    }

    const decision = evaluateCaseDecision(c);
    if (!decision.canExecuteNow) {
      const code = decision.jurisdictionRuleValid.blockingRuleCode || "EXECUTION_PRECONDITIONS_NOT_MET";
      this.logEvent({
        caseId: c.id,
        actorId: actor.actorId,
        actorRole: actor.role,
        action: "EXECUTE_SUCCESSION",
        previousState: c.state,
        newState: c.state,
        ruleVersion: c.ruleVersion,
        outcome: "DENIED",
        reasonCode: code,
      });
      throw new Error(`${code}: ${decision.jurisdictionRuleValid.detail}`);
    }

    const prevState = c.state;
    const sim = simulateSettlement(c, destination);
    const txHash = "";

    c.state = "EXECUTADO";
    c.lockVersion += 1;
    c.execution = {
      idempotencyKey,
      executedByActorId: actor.actorId,
      destination,
      grossAmountBrl: sim.grossAmountBrl,
      penaltyBrl: sim.penaltyBrl,
      netAmountBrl: sim.netAmountBrl,
      executedAt: new Date().toISOString(),
      txHashTestnet: txHash,
      distribution: sim.distribution,
    };
    this.processedIdempotencyKeys.add(idempotencyKey);

    this.logEvent({
      caseId: c.id,
      actorId: actor.actorId,
      actorRole: actor.role,
      action: "EXECUTE_SUCCESSION",
      previousState: prevState,
      newState: "EXECUTADO",
      ruleVersion: c.ruleVersion,
      outcome: "ALLOWED",
      reasonCode: `EXECUTED_${destination}`,
    });

    return c;
  }

  public getAuditLogs(actor: ActorContext): AuditLogEntry[] {
    this.assertAuth(actor, "VIEW_AUDIT_TRAIL", "AUDIT", "INDICACAO_ATIVA", "GLOBAL");
    return this.auditLogs;
  }

  public attachEvidenceAnchor(caseId: string, hash: string, txHash: string) {
    const c = this.cases.get(caseId);
    if (!c) throw new Error("CASE_NOT_FOUND");
    const evidence = [...c.evidences].reverse().find((item) => item.sha3_512 === hash.toLowerCase());
    if (!evidence) throw new Error("EVIDENCE_NOT_FOUND_FOR_ANCHOR");
    evidence.txHashTestnet = txHash;
    this.logEvent({ caseId, actorId: "server-relay", actorRole: "BENEFICIARIO", action: "EVIDENCE_ANCHORED", previousState: c.state, newState: c.state, ruleVersion: c.ruleVersion, outcome: "ALLOWED", reasonCode: "SEPOLIA_RECEIPT_CONFIRMED" });
    return c;
  }

  public verifyPublicDocumentHash(hash: string) {
    const normalized = hash.trim().toLowerCase();
    if (!/^[0-9a-f]{128}$/.test(normalized)) {
      return { validFormat: false, verified: false, error: "Formato inválido: informe um hash SHA3-512 (128 caracteres hex)." };
    }
    for (const c of this.cases.values()) {
      const ev = c.evidences.find((e) => e.sha3_512 === normalized);
      if (ev) {
        // Resposta publica SEM DADOS PESSOAIS (omite nomes, familia, beneficiarios)
        return {
          validFormat: true,
          verified: true,
          recordId: ev.id,
          anchoredAt: ev.submittedAt,
          txHashTestnet: ev.txHashTestnet,
          network: "Testnet Pública (Simulada)",
          ruleVersion: c.ruleVersion,
          personalDataExposed: false,
        };
      }
    }
    return { validFormat: true, verified: false, error: "Hash não encontrado no registro público." };
  }
}

const globalForStore = globalThis as unknown as { cartorioEngine?: CartorioEngine };
export const cartorioEngine = globalForStore.cartorioEngine ?? new CartorioEngine();
if (process.env.NODE_ENV !== "production") {
  globalForStore.cartorioEngine = cartorioEngine;
}
