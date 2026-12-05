import { beforeEach, describe, expect, it } from "vitest";
import { sha3_512 } from "js-sha3";
import { DEMO_ACTORS } from "@/lib/authorization";
import { evaluateCaseDecision } from "@/lib/rules";
import { cartorioEngine } from "@/lib/store";

describe("Desafio 06 · Cartório Digital (Regras, OWASP, Concorrência e Idempotência)", () => {
  beforeEach(() => {
    cartorioEngine.reset();
  });

  it("rejeita soma de percentuais diferente de 100% e beneficiário duplicado", () => {
    expect(() =>
      cartorioEngine.createCase(DEMO_ACTORS.TITULAR, {
        familyLabel: "Família Erro",
        jurisdiction: "JURISDICAO_A",
        totalQuotas: 10,
        quotaUnitValueBrl: 750,
        beneficiaries: [
          { syntheticCode: "ERR-1", displayName: "A", basisPoints: 6000 },
          { syntheticCode: "ERR-2", displayName: "B", basisPoints: 3000 },
        ],
      })
    ).toThrow(/PERCENTAGE_SUM_NOT_100/);

    expect(() =>
      cartorioEngine.createCase(DEMO_ACTORS.TITULAR, {
        familyLabel: "Família Duplicada",
        jurisdiction: "JURISDICAO_A",
        totalQuotas: 10,
        quotaUnitValueBrl: 750,
        beneficiaries: [
          { syntheticCode: "DUP-1", displayName: "A", basisPoints: 5000 },
          { syntheticCode: "DUP-1", displayName: "A", basisPoints: 5000 },
        ],
      })
    ).toThrow(/DUPLICATE_BENEFICIARY/);
  });

  it("impede alteração ou revogação após início da análise", () => {
    expect(() =>
      cartorioEngine.updateOrRevokeIndication(DEMO_ACTORS.TITULAR, "CASO-SILVA-001", [
        { syntheticCode: "NEW-1", displayName: "Outro", basisPoints: 10000 },
      ])
    ).toThrow(/LOCKED_AFTER_ANALYSIS_STARTED/);
  });

  it("permite substituir indicação ativa, cria nova versão e preserva a anterior", () => {
    const created = cartorioEngine.createCase(DEMO_ACTORS.TITULAR, {
      familyLabel: "Família Versionada",
      jurisdiction: "JURISDICAO_A",
      totalQuotas: 10,
      quotaUnitValueBrl: 750,
      beneficiaries: [{ syntheticCode: "VER-01", displayName: "A", basisPoints: 10000 }],
    });
    const updated = cartorioEngine.updateOrRevokeIndication(DEMO_ACTORS.TITULAR, created.id, [
      { syntheticCode: "VER-02", displayName: "B", basisPoints: 10000 },
    ], created.lockVersion);
    expect(updated.instructionVersion).toBe(2);
    expect(updated.previousVersions).toHaveLength(1);
    expect(updated.beneficiaries[0].syntheticCode).toBe("VER-02");
    cartorioEngine.reset();
    expect(cartorioEngine.getCase(created.id)).toBeUndefined();
    expect(cartorioEngine.getCase("CASO-SILVA-001")?.instructionVersion).toBe(2);
  });

  it("impede que a mesma testemunha confirme duas vezes", () => {
    expect(() =>
      cartorioEngine.confirmAsWitness(DEMO_ACTORS.TESTEMUNHA_1, "CASO-OLIVEIRA-002")
    ).toThrow(/DUPLICATE_WITNESS_BLOCKED/);
  });

  it("aceita quórum de duas entre três testemunhas distintas", () => {
    const created = cartorioEngine.createCase(DEMO_ACTORS.TITULAR, {
      familyLabel: "Família Quórum",
      jurisdiction: "JURISDICAO_A",
      totalQuotas: 10,
      quotaUnitValueBrl: 750,
      beneficiaries: [{ syntheticCode: "Q-01", displayName: "Pessoa fictícia", basisPoints: 10000 }],
    });
    cartorioEngine.reportEvent(DEMO_ACTORS.BENEFICIARIO, created.id);
    cartorioEngine.submitEvidence(DEMO_ACTORS.BENEFICIARIO, created.id, {
      docType: "COMPROVACAO_VINCULO",
      fileName: "comprovante-ficticio",
      sha3_512: sha3_512("evidencia quórum"),
    });
    cartorioEngine.confirmAsWitness(DEMO_ACTORS.TESTEMUNHA_1, created.id);
    cartorioEngine.confirmAsWitness(DEMO_ACTORS.TESTEMUNHA_3, created.id);
    expect(cartorioEngine.getCase(created.id)?.witnessConfirmations).toHaveLength(2);
    expect(cartorioEngine.getCase(created.id)?.state).toBe("APROVADO_EXECUCAO");
  });

  it("bloqueia a decisão quando falta documento obrigatório da jurisdição", () => {
    const created = cartorioEngine.createCase(DEMO_ACTORS.TITULAR, {
      familyLabel: "Família Evidência",
      jurisdiction: "JURISDICAO_B",
      totalQuotas: 10,
      quotaUnitValueBrl: 750,
      beneficiaries: [{ syntheticCode: "EV-01", displayName: "Pessoa fictícia", basisPoints: 10000 }],
    });
    cartorioEngine.reportEvent(DEMO_ACTORS.BENEFICIARIO, created.id);
    cartorioEngine.submitEvidence(DEMO_ACTORS.BENEFICIARIO, created.id, {
      docType: "COMPROVACAO_VINCULO",
      fileName: "comprovante-ficticio",
      sha3_512: sha3_512("evidencia obrigatoria"),
    });

    const decision = evaluateCaseDecision(cartorioEngine.getCase(created.id)!);
    expect(decision.canExecuteNow).toBe(false);
    expect(decision.jurisdictionRuleValid.blockingRuleCode).toBe("REQUIRED_EVIDENCE_MISSING");
  });

  it("mantém Caso B pendente mesmo com 2 testemunhas até haver revisão de analista (Regra B.3)", () => {
    expect(() =>
      cartorioEngine.executeSuccession(
        DEMO_ACTORS.EXECUTOR,
        "CASO-SILVA-001",
        "PORTABILIDADE",
        "idem-01"
      )
    ).toThrow(/REGRA-B\.3/);

    cartorioEngine.analystReview(
      DEMO_ACTORS.ANALISTA,
      "CASO-SILVA-001",
      "APPROVED",
      "Documentação e regra conferidas."
    );
    const executed = cartorioEngine.executeSuccession(
      DEMO_ACTORS.EXECUTOR,
      "CASO-SILVA-001",
      "RESGATE",
      "idem-02"
    );
    expect(executed.state).toBe("EXECUTADO");
    expect(executed.execution?.penaltyBrl).toBe(300); // 2% de R$ 15.000
    expect(executed.execution?.netAmountBrl).toBe(14700);
  });

  it("aplica OWASP Deny by Default e segregação de funções no servidor", () => {
    expect(() =>
      cartorioEngine.analystReview(
        DEMO_ACTORS.BENEFICIARIO,
        "CASO-SILVA-001",
        "APPROVED",
        "Tentativa indevida"
      )
    ).toThrow(/FORBIDDEN_SEGREGATION_OF_DUTIES/);

    expect(() => cartorioEngine.getAuditLogs(DEMO_ACTORS.BENEFICIARIO)).toThrow(
      /FORBIDDEN_SEGREGATION_OF_DUTIES/
    );
  });

  it("garante decisão consistente e no máximo 1 execução sob concorrência", () => {
    cartorioEngine.confirmAsWitness(DEMO_ACTORS.TESTEMUNHA_2, "CASO-OLIVEIRA-002");
    const c = cartorioEngine.getCase("CASO-OLIVEIRA-002")!;
    const snapshotLock = c.lockVersion;

    // Primeira execução passa
    cartorioEngine.executeSuccession(
      DEMO_ACTORS.EXECUTOR,
      "CASO-OLIVEIRA-002",
      "PORTABILIDADE",
      "exec-key-1",
      snapshotLock
    );

    // Segunda execução concorrente com outra chave falha
    expect(() =>
      cartorioEngine.executeSuccession(
        DEMO_ACTORS.EXECUTOR,
        "CASO-OLIVEIRA-002",
        "RESGATE",
        "exec-key-2",
        snapshotLock
      )
    ).toThrow(/DOUBLE_EXECUTION_PREVENTED/);
  });

  it("verifica documento público por hash SHA3-512 sem expor dados pessoais", () => {
    const hash = sha3_512("DOC-FICTICIO-FAMILIA-SILVA-TERMO-V2-2026");
    const verification = cartorioEngine.verifyPublicDocumentHash(hash);
    expect(verification.verified).toBe(true);
    expect(verification.personalDataExposed).toBe(false);
    expect(JSON.stringify(verification)).not.toContain("Maria");
    expect(JSON.stringify(verification)).not.toContain("Silva");
  });
});
