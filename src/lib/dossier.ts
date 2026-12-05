import { randomBytes } from "node:crypto";
import { sha3_512 } from "js-sha3";
import { hashDossierManifest } from "./dossier-format";
export { canonicalJson, hashDossierManifest, verifyDossierBundle } from "./dossier-format";
import type { AuditLogEntry, JurisdictionCode, SuccessionCase } from "./types";
import type { AnchorProof } from "./evm";
import { getCaseRequirements, JURISDICTION_RULES } from "./rules";

export type DossierManifestV1 = {
  schema: "cartorio-digital.decision-dossier/v1";
  caseReference: string;
  indicationVersion: number;
  eventReportedAt: string | null;
  rules: {
    code: JurisdictionCode;
    version: string;
    requiredEvidenceTypes: string[];
    requiredIndependentConfirmations: number;
    requiresHumanAnalystReview: boolean;
    contestationWindowHours: number;
  }[];
  beneficiaries: { reference: string; jurisdiction: JurisdictionCode; shareBasisPoints: number }[];
  evidence: { reference: string; type: string; sha3_512: string; submittedAt: string; transactionHash: string | null }[];
  witnessApprovals: { role: string; confirmedAt: string; evidenceHash: string }[];
  analystReview: { decision: string; reviewedAt: string; noteHash: string } | null;
  contestation: { status: string; contestedAt: string; deadlineAt: string; resolvedAt: string | null; resolutionNoteHash: string | null } | null;
  auditTrail: { timestamp: string; role: string; action: string; previousState: string; newState: string; ruleVersion: string; outcome: string; reasonCode: string }[];
  simulatedSettlement: {
    destination: string;
    executedAt: string;
    grossAmountBrl: number;
    penaltyBrl: number;
    netAmountBrl: number;
    distribution: { beneficiaryReference: string; percent: number; netShareBrl: number }[];
  };
};

export type DossierBundleV1 = {
  schema: "cartorio-digital.proof-bundle/v1";
  algorithm: "SHA3-512";
  salt: string;
  manifest: DossierManifestV1;
  manifestHash: string;
  proof?: AnchorProof;
};

export function buildDossierManifest(c: SuccessionCase, audit: AuditLogEntry[]): DossierManifestV1 {
  if (!c.execution) throw new Error("DOSSIER_REQUIRES_EXECUTION");
  const requirements = getCaseRequirements(c);
  const rolesByActor = new Map(c.witnessConfirmations.map(item => [item.witnessActorId, item.witnessLabel]));
  const roleLabel = (actorId: string) => actorId === c.analystReview?.analystActorId ? "ANALISTA" : rolesByActor.get(actorId)?.toUpperCase().replaceAll(" ", "_") || "PARTICIPANTE";
  const beneficiaryReferences = new Map(c.beneficiaries.map(item => [item.syntheticCode, item.id]));

  return {
    schema: "cartorio-digital.decision-dossier/v1",
    caseReference: c.id,
    indicationVersion: c.instructionVersion,
    eventReportedAt: c.eventReportedAt || null,
    rules: requirements.jurisdictions.map(code => {
      const rule = JURISDICTION_RULES[code];
      return {
        code,
        version: rule.version,
        requiredEvidenceTypes: [...rule.requiredEvidenceTypes].sort(),
        requiredIndependentConfirmations: rule.requiredIndependentConfirmations,
        requiresHumanAnalystReview: rule.requiresHumanAnalystReview,
        contestationWindowHours: rule.contestationWindowHours,
      };
    }),
    beneficiaries: c.beneficiaries.map(item => ({
      reference: item.id,
      jurisdiction: item.jurisdiction || c.jurisdiction,
      shareBasisPoints: item.basisPoints,
    })).sort((a, b) => a.reference.localeCompare(b.reference)),
    evidence: c.evidences.map(item => ({
      reference: item.id,
      type: item.docType,
      sha3_512: item.sha3_512,
      submittedAt: item.submittedAt,
      transactionHash: item.txHashTestnet || null,
    })).sort((a, b) => a.reference.localeCompare(b.reference)),
    witnessApprovals: c.witnessConfirmations.map(item => ({
      role: roleLabel(item.witnessActorId),
      confirmedAt: item.confirmedAt,
      evidenceHash: item.evidenceHash,
    })).sort((a, b) => a.role.localeCompare(b.role)),
    analystReview: c.analystReview ? {
      decision: c.analystReview.decision,
      reviewedAt: c.analystReview.reviewedAt,
      noteHash: sha3_512(c.analystReview.note),
    } : null,
    contestation: c.contestation ? {
      status: c.contestation.status,
      contestedAt: c.contestation.contestedAt,
      deadlineAt: c.contestation.deadlineAt,
      resolvedAt: c.contestation.resolvedAt || null,
      resolutionNoteHash: c.contestation.resolutionNote ? sha3_512(c.contestation.resolutionNote) : null,
    } : null,
    auditTrail: audit.filter(item => item.caseId === c.id).map(item => ({
      timestamp: item.timestamp,
      role: item.actorRole,
      action: item.action,
      previousState: item.previousState,
      newState: item.newState,
      ruleVersion: item.ruleVersion,
      outcome: item.outcome,
      reasonCode: item.reasonCode,
    })),
    simulatedSettlement: {
      destination: c.execution.destination,
      executedAt: c.execution.executedAt,
      grossAmountBrl: c.execution.grossAmountBrl,
      penaltyBrl: c.execution.penaltyBrl,
      netAmountBrl: c.execution.netAmountBrl,
      distribution: c.execution.distribution.map(item => ({
        beneficiaryReference: beneficiaryReferences.get(item.syntheticCode) || "UNKNOWN",
        percent: item.percent,
        netShareBrl: item.netShareBrl,
      })).sort((a, b) => a.beneficiaryReference.localeCompare(b.beneficiaryReference)),
    },
  };
}

export function createDossierBundle(manifest: DossierManifestV1): DossierBundleV1 {
  const salt = randomBytes(32).toString("hex");
  return { schema: "cartorio-digital.proof-bundle/v1", algorithm: "SHA3-512", salt, manifest, manifestHash: hashDossierManifest(manifest, salt) };
}

