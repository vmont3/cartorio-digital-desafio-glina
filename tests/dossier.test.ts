import { describe, expect, it } from "vitest";
import { createDossierBundle, hashDossierManifest, verifyDossierBundle, type DossierManifestV1 } from "@/lib/dossier";

const manifest = {
  schema: "cartorio-digital.decision-dossier/v1",
  caseReference: "DEMO-CASE-01",
  indicationVersion: 2,
  eventReportedAt: "2026-12-05T10:00:00.000Z",
  rules: [{ code: "JURISDICAO_A", version: "A.1", requiredEvidenceTypes: ["COMPROVACAO_VINCULO"], requiredIndependentConfirmations: 2, requiresHumanAnalystReview: false, contestationWindowHours: 48 }],
  beneficiaries: [{ reference: "BEN-01", jurisdiction: "JURISDICAO_A", shareBasisPoints: 10000 }],
  evidence: [{ reference: "DOC-01", type: "COMPROVACAO_VINCULO", sha3_512: "a".repeat(128), submittedAt: "2026-12-05T10:00:00.000Z", transactionHash: "0x" + "1".repeat(64) }],
  witnessApprovals: [{ role: "TESTEMUNHA_1", confirmedAt: "2026-12-05T10:01:00.000Z", evidenceHash: "a".repeat(128) }],
  analystReview: null,
  contestation: null,
  auditTrail: [],
  simulatedSettlement: { destination: "RESGATE", executedAt: "2026-12-05T10:02:00.000Z", grossAmountBrl: 1000, penaltyBrl: 15, netAmountBrl: 985, distribution: [{ beneficiaryReference: "BEN-01", percent: 100, netShareBrl: 985 }] },
} satisfies DossierManifestV1;

describe("dossiê canônico e pacote de prova", () => {
  it("gera o mesmo hash para objetos equivalentes com chaves em ordens diferentes", () => {
    const reordered = Object.fromEntries(Object.entries(manifest).reverse()) as unknown as DossierManifestV1;
    const salt = "ab".repeat(32);
    expect(hashDossierManifest(reordered, salt)).toBe(hashDossierManifest(manifest, salt));
  });

  it("detecta alteração no conteúdo e no salt do pacote exportado", () => {
    const bundle = createDossierBundle(manifest);
    expect(verifyDossierBundle(bundle)).toBe(true);
    expect(verifyDossierBundle({ ...bundle, salt: "cd".repeat(32) })).toBe(false);
    expect(verifyDossierBundle({ ...bundle, manifest: { ...bundle.manifest, simulatedSettlement: { ...bundle.manifest.simulatedSettlement, netAmountBrl: 1 } } })).toBe(false);
  });

  it("rejeita salt fora do formato previsto", () => {
    expect(() => hashDossierManifest(manifest, "xyz")).toThrow("INVALID_DOSSIER_SALT");
  });
});
