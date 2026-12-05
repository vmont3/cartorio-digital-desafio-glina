import {
  DecisionBreakdown,
  DestinationChoice,
  JurisdictionCode,
  JurisdictionRule,
  SuccessionCase,
} from "./types";

export const JURISDICTION_RULES: Record<JurisdictionCode, JurisdictionRule> = {
  JURISDICAO_A: {
    code: "JURISDICAO_A",
    version: "v1.0-ficticia-A",
    label: "Jurisdição A (Regra Sintética A)",
    requiredDocuments: [
      "Comunicação fictícia de evento sucessório",
      "Comprovação sintética de vínculo",
    ],
    requiredEvidenceTypes: ["COMPROVACAO_VINCULO"],
    requiredIndependentConfirmations: 2,
    requiresHumanAnalystReview: false,
    contestationWindowHours: 24,
    redemptionPenaltyBps: 150, // 1.50%
    portabilityPenaltyBps: 0,
    blockingClauseCode: "REGRA-A.2",
    blockingClauseExplanation:
      "Na hipótese da Jurisdição A, a execução exige documento autêntico, 2 confirmações de pessoas distintas e ausência de contestação.",
  },
  JURISDICAO_B: {
    code: "JURISDICAO_B",
    version: "v1.0-ficticia-B",
    label: "Jurisdição B (Regra Sintética B)",
    requiredDocuments: [
      "Comunicação fictícia de evento sucessório",
      "Comprovação sintética de vínculo",
      "Termo fictício de conferência",
    ],
    requiredEvidenceTypes: ["COMPROVACAO_VINCULO", "TERMO_CONFERENCIA"],
    requiredIndependentConfirmations: 2,
    requiresHumanAnalystReview: true,
    contestationWindowHours: 48,
    redemptionPenaltyBps: 200, // 2.00%
    portabilityPenaltyBps: 0,
    blockingClauseCode: "REGRA-B.3",
    blockingClauseExplanation:
      "Na hipótese da Jurisdição B, mesmo com documento autêntico e 2 testemunhas distintas, o item REGRA-B.3 exige revisão obrigatória de analista humano antes da execução.",
  },
};

export function getCaseRequirements(c: SuccessionCase) {
  const jurisdictions = [...new Set([
    c.jurisdiction,
    ...c.beneficiaries.map((beneficiary) => beneficiary.jurisdiction || c.jurisdiction),
  ])];
  const rules = jurisdictions.map((jurisdiction) => JURISDICTION_RULES[jurisdiction]);
  return {
    jurisdictions,
    isCrossBorder: jurisdictions.some((jurisdiction) => jurisdiction !== c.jurisdiction),
    requiredEvidenceTypes: [...new Set(rules.flatMap((rule) => rule.requiredEvidenceTypes))],
    requiredIndependentConfirmations: Math.max(...rules.map((rule) => rule.requiredIndependentConfirmations)),
    requiresHumanAnalystReview: rules.some((rule) => rule.requiresHumanAnalystReview),
    contestationWindowHours: Math.min(...rules.map((rule) => rule.contestationWindowHours)),
    ruleVersions: rules.map((rule) => ({ jurisdiction: rule.code, version: rule.version })),
  };
}

export function validateBeneficiaries(
  beneficiaries: { syntheticCode: string; displayName: string; basisPoints: number; jurisdiction?: JurisdictionCode }[]
): { ok: true } | { ok: false; code: string; message: string } {
  if (!beneficiaries || beneficiaries.length === 0) {
    return {
      ok: false,
      code: "EMPTY_BENEFICIARIES",
      message: "Cadastre ao menos um beneficiário para registrar a indicação.",
    };
  }

  const seenCodes = new Set<string>();
  let totalBps = 0;

  for (const b of beneficiaries) {
    const normalized = b.syntheticCode.trim().toUpperCase();
    if (!normalized || !b.displayName.trim()) {
      return {
        ok: false,
        code: "INVALID_BENEFICIARY_FIELDS",
        message: "Todos os beneficiários precisam de identificador sintético e nome fictício.",
      };
    }
    if (seenCodes.has(normalized)) {
      return {
        ok: false,
        code: "DUPLICATE_BENEFICIARY",
        message: `Beneficiário duplicado detectado (${normalized}). Cada beneficiário só pode constar uma vez.`,
      };
    }
    if (!Number.isInteger(b.basisPoints) || b.basisPoints <= 0) {
      return {
        ok: false,
        code: "INVALID_PERCENTAGE",
        message: "Cada beneficiário deve possuir percentual positivo válido.",
      };
    }
    if (b.jurisdiction && !Object.hasOwn(JURISDICTION_RULES, b.jurisdiction)) {
      return { ok: false, code: "INVALID_BENEFICIARY_JURISDICTION", message: "Selecione uma jurisdiÃ§Ã£o vÃ¡lida para cada beneficiÃ¡rio." };
    }
    seenCodes.add(normalized);
    totalBps += b.basisPoints;
  }

  if (totalBps !== 10000) {
    const pct = (totalBps / 100).toFixed(2);
    return {
      ok: false,
      code: "PERCENTAGE_SUM_NOT_100",
      message: `A soma dos percentuais está em ${pct}%. É obrigatório fechar exatamente em 100,00%.`,
    };
  }

  return { ok: true };
}

export function evaluateCaseDecision(c: SuccessionCase): DecisionBreakdown {
  const rule = JURISDICTION_RULES[c.jurisdiction];
  const requirements = getCaseRequirements(c);
  const hasEvidence = c.evidences.length > 0;
  const missingEvidence = requirements.requiredEvidenceTypes.filter((type) => !c.evidences.some((e) => e.docType === type));
  const distinctWitnesses = new Set(c.witnessConfirmations.map((w) => w.witnessActorId)).size;
  const hasRequiredWitnesses = distinctWitnesses >= requirements.requiredIndependentConfirmations;
  const isContested = c.state === "CONTESTADO" || c.contestation?.status === "OPEN" || c.contestation?.status === "UPHELD";
  const hasAnalystApproval = c.analystReview?.decision === "APPROVED";

  // Registrar o hash demonstra integridade do conteúdo, não identidade ou autenticidade jurídica.
  const evidenceRecorded = {
    passed: hasEvidence,
    detail: hasEvidence
      ? `Evidência registrada por hash SHA3-512 (${c.evidences.length} registro(s)). Isso não comprova identidade nem autenticidade jurídica do documento.`
      : "Nenhuma evidência documental fictícia ancorada até o momento.",
  };

  // Camada 2: Validade da regra ficticia da jurisdicao
  let jurisdictionRuleValid: DecisionBreakdown["jurisdictionRuleValid"];

  if (isContested) {
    jurisdictionRuleValid = {
      passed: false,
      blockingRuleCode: "REGRA-CONTESTACAO",
      detail:
        "Caso bloqueado por contestação registrada no prazo de teste. Encaminhado para avaliação humana fora do fluxo automático.",
    };
  } else if (c.analystReview?.decision === "REJECTED") {
    jurisdictionRuleValid = { passed: false, blockingRuleCode: "REVIEW_REJECTED", detail: "O analista recusou a liberação. Consulte o parecer e solicite nova análise." };
  } else if (!c.eventReportedAt || missingEvidence.length > 0) {
    jurisdictionRuleValid = { passed: false, blockingRuleCode: "REQUIRED_EVIDENCE_MISSING", detail: !c.eventReportedAt ? "Comunique o evento sucessório antes da análise." : `Evidências pendentes: ${missingEvidence.join(", ")}.` };
  } else if (!hasRequiredWitnesses) {
    jurisdictionRuleValid = {
      passed: false,
      blockingRuleCode: rule.code === "JURISDICAO_A" ? "REGRA-A.2" : "REGRA-B.2",
      detail: `Faltam confirmações independentes: ${distinctWitnesses} de ${rule.requiredIndependentConfirmations} testemunhas distintas confirmadas.`,
    };
  } else if (requirements.requiresHumanAnalystReview && !hasAnalystApproval) {
    jurisdictionRuleValid = {
      passed: false,
      blockingRuleCode: requirements.isCrossBorder ? "CROSS_BORDER_HUMAN_REVIEW" : rule.blockingClauseCode,
      detail: requirements.isCrossBorder
        ? `BeneficiÃ¡rios em jurisdiÃ§Ãµes distintas exigem revisÃ£o humana conjunta. Regras aplicadas: ${requirements.ruleVersions.map((item) => `${item.jurisdiction} ${item.version}`).join(" + ")}.`
        : rule.blockingClauseExplanation,
    };
  } else {
    jurisdictionRuleValid = {
      passed: true,
      detail: `Requisitos da ${rule.label} (${rule.version}) satisfeitos no ambiente fictício.`,
    };
  }

  // Camada 3: Autorizacao operacional
  const isAlreadyExecuted = c.state === "EXECUTADO";
  const canExecuteNow =
    evidenceRecorded.passed &&
    jurisdictionRuleValid.passed &&
    !isContested &&
    !isAlreadyExecuted &&
    c.state !== "REVOGADA";

  const operationAuthorized = {
    passed: canExecuteNow || isAlreadyExecuted,
    detail: isAlreadyExecuted
      ? "Execução única já concluída e registrada com proteção de idempotência."
      : canExecuteNow
      ? "Operação liberada para execução por ator com papel EXECUTOR (segregado do solicitante e do analista)."
      : "Execução bloqueada até o registro das evidências e o cumprimento das regras da jurisdição.",
  };

  return {
    evidenceRecorded,
    jurisdictionRuleValid,
    operationAuthorized,
    canExecuteNow,
  };
}

export function simulateSettlement(
  c: SuccessionCase,
  destination: DestinationChoice
) {
  const rule = JURISDICTION_RULES[c.jurisdiction];
  const grossAmountBrl = Number((c.totalQuotas * c.quotaUnitValueBrl).toFixed(2));
  const penaltyBps =
    destination === "RESGATE" ? rule.redemptionPenaltyBps : rule.portabilityPenaltyBps;
  const penaltyBrl = Number(((grossAmountBrl * penaltyBps) / 10000).toFixed(2));
  const netAmountBrl = Number((grossAmountBrl - penaltyBrl).toFixed(2));

  const cents = Math.round(netAmountBrl * 100);
  const shares = c.beneficiaries.map(b => Math.floor(cents * b.basisPoints / 10000));
  let remainder = cents - shares.reduce((sum, share) => sum + share, 0);
  const order = c.beneficiaries.map((b, i) => ({ i, fraction: cents * b.basisPoints % 10000 })).sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  for (const { i } of order) { if (remainder-- <= 0) break; shares[i]++; }
  const distribution = c.beneficiaries.map((b, i) => ({
    syntheticCode: b.syntheticCode,
    displayName: b.displayName,
    percent: b.basisPoints / 100,
    netShareBrl: shares[i] / 100,
  }));

  return {
    destination,
    penaltyPercent: penaltyBps / 100,
    grossAmountBrl,
    penaltyBrl,
    netAmountBrl,
    distribution,
    formulaText:
      destination === "RESGATE"
        ? `Resgate = Bruto (R$ ${grossAmountBrl.toFixed(2)}) - Penalidade fictícia ${(
            penaltyBps / 100
          ).toFixed(2)}% (R$ ${penaltyBrl.toFixed(2)}) = R$ ${netAmountBrl.toFixed(2)}`
        : `Portabilidade = Transferência integral de ${c.totalQuotas} cotas sem penalidade fictícia (0,00%) = R$ ${netAmountBrl.toFixed(2)}`,
  };
}
