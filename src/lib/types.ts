export type Role =
  | "TITULAR"
  | "BENEFICIARIO"
  | "TESTEMUNHA_1"
  | "TESTEMUNHA_2"
  | "TESTEMUNHA_3"
  | "ANALISTA"
  | "EXECUTOR"
  | "AUDITOR";

export type JurisdictionCode = "JURISDICAO_A" | "JURISDICAO_B";

export type CaseState =
  | "INDICACAO_ATIVA"
  | "REVOGADA"
  | "EVENTO_COMUNICADO"
  | "EM_CONFERENCIA"
  | "AGUARDANDO_REVISAO_HUMANA"
  | "CONTESTADO"
  | "APROVADO_EXECUCAO"
  | "EXECUTADO";

export type DestinationChoice = "PORTABILIDADE" | "RESGATE";

export interface BeneficiaryAllocation {
  id: string;
  syntheticCode: string; // Ex: SILVA-01 (sem CPF ou PII real)
  displayName: string;   // Nome ficticio apenas para exibicao interna controlada
  jurisdiction?: JurisdictionCode;
  unawareOfBenefit?: boolean;
  basisPoints: number;   // 10000 = 100.00% (precisao inteira sem erro de ponto flutuante)
}

export interface JurisdictionRule {
  code: JurisdictionCode;
  version: string;
  label: string;
  requiredDocuments: string[];
  requiredEvidenceTypes: DocumentEvidence["docType"][];
  requiredIndependentConfirmations: number;
  requiresHumanAnalystReview: boolean;
  contestationWindowHours: number;
  redemptionPenaltyBps: number; // Ex: 200 = 2.00%
  portabilityPenaltyBps: number;
  blockingClauseCode: string;
  blockingClauseExplanation: string;
}

export interface DocumentEvidence {
  id: string;
  docType: "COMUNICACAO_EVENTO" | "COMPROVACAO_VINCULO" | "TERMO_CONFERENCIA";
  fileName: string;
  sha3_512: string; // Calculado no navegador (client-side), sem enviar PII ao registro publico
  submittedByActorId: string;
  submittedAt: string;
  txHashTestnet?: string;
}

export interface WitnessConfirmation {
  witnessActorId: string; // Usado para impedir que a mesma pessoa confirme duas vezes
  witnessLabel: string;
  confirmedAt: string;
  evidenceHash: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  caseId: string;
  actorId: string;
  actorRole: Role;
  action: string;
  previousState: CaseState | "NONE";
  newState: CaseState;
  ruleVersion: string;
  outcome: "ALLOWED" | "DENIED";
  reasonCode: string;
  // OWASP Logging: NUNCA incluir PII, CPF, senhas, tokens ou conteudo de documentos
}

export interface SuccessionCase {
  id: string;
  familyLabel: string; // Ex: Familia Silva (ficticia)
  jurisdiction: JurisdictionCode;
  ruleVersion: string;
  instructionVersion: number;
  totalQuotas: number;
  quotaUnitValueBrl: number;
  state: CaseState;
  lockVersion: number; // Controle de concorrencia otimista (evita dupla execucao)
  createdByActorId: string;
  eventReportedAt?: string;
  beneficiaries: BeneficiaryAllocation[];
  previousVersions: {
    version: number;
    revokedAt: string;
    beneficiaries: BeneficiaryAllocation[];
  }[];
  evidences: DocumentEvidence[];
  witnessConfirmations: WitnessConfirmation[];
  analystReview?: {
    analystActorId: string;
    decision: "APPROVED" | "REJECTED";
    note: string;
    reviewedAt: string;
  };
  contestation?: {
    contestedByActorId: string;
    reason: string;
    contestedAt: string;
    deadlineAt: string;
    stateBeforeContest: CaseState;
    status: "OPEN" | "DISMISSED" | "UPHELD";
    resolvedByActorId?: string;
    resolutionNote?: string;
    resolvedAt?: string;
  };
  execution?: {
    idempotencyKey: string;
    executedByActorId: string;
    destination: DestinationChoice;
    grossAmountBrl: number;
    penaltyBrl: number;
    netAmountBrl: number;
    executedAt: string;
    txHashTestnet: string;
    distribution: {
      syntheticCode: string;
      displayName: string;
      percent: number;
      netShareBrl: number;
    }[];
  };
}

export interface DecisionBreakdown {
  evidenceRecorded: {
    passed: boolean;
    detail: string;
  };
  jurisdictionRuleValid: {
    passed: boolean;
    blockingRuleCode?: string;
    detail: string;
  };
  operationAuthorized: {
    passed: boolean;
    detail: string;
  };
  canExecuteNow: boolean;
}
