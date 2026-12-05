import { Role } from "./types";

export type ActionName =
  | "CREATE_OR_UPDATE_INDICATION"
  | "REVOKE_INDICATION"
  | "REPORT_SUCCESSION_EVENT"
  | "UPLOAD_EVIDENCE"
  | "CONFIRM_AS_WITNESS"
  | "CONTEST_CASE"
  | "RESOLVE_CONTESTATION"
  | "ANALYST_REVIEW"
  | "EXECUTE_SUCCESSION"
  | "VIEW_AUDIT_TRAIL";

/**
 * OWASP Authorization Cheat Sheet:
 * - Deny by Default: qualquer par (role, action) fora da matriz e negado no servidor.
 * - Segregacao de Funcoes: quem solicita/indica nao confirma como testemunha,
 *   nao aprova como analista e nao executa a liquidacao.
 */
const PERMISSION_MATRIX: Record<Role, ActionName[]> = {
  TITULAR: ["CREATE_OR_UPDATE_INDICATION", "REVOKE_INDICATION"],
  BENEFICIARIO: ["REPORT_SUCCESSION_EVENT", "UPLOAD_EVIDENCE", "CONTEST_CASE"],
  TESTEMUNHA_1: ["CONFIRM_AS_WITNESS"],
  TESTEMUNHA_2: ["CONFIRM_AS_WITNESS"],
  TESTEMUNHA_3: ["CONFIRM_AS_WITNESS"],
  ANALISTA: ["ANALYST_REVIEW", "RESOLVE_CONTESTATION", "VIEW_AUDIT_TRAIL"],
  EXECUTOR: ["EXECUTE_SUCCESSION", "VIEW_AUDIT_TRAIL"],
  AUDITOR: ["VIEW_AUDIT_TRAIL"],
};

export interface ActorContext {
  actorId: string;
  role: Role;
  label: string;
}

export const DEMO_ACTORS: Record<Role, ActorContext> = {
  TITULAR: { actorId: "actor-titular-01", role: "TITULAR", label: "Titular (Indicação)" },
  BENEFICIARIO: {
    actorId: "actor-benef-01",
    role: "BENEFICIARIO",
    label: "Beneficiário (Herdeiro)",
  },
  TESTEMUNHA_1: {
    actorId: "actor-witness-01",
    role: "TESTEMUNHA_1",
    label: "Testemunha 1 (Independente)",
  },
  TESTEMUNHA_2: {
    actorId: "actor-witness-02",
    role: "TESTEMUNHA_2",
    label: "Testemunha 2 (Independente)",
  },
  TESTEMUNHA_3: {
    actorId: "actor-witness-03",
    role: "TESTEMUNHA_3",
    label: "Testemunha 3 (Independente)",
  },
  ANALISTA: {
    actorId: "actor-analyst-01",
    role: "ANALISTA",
    label: "Analista (Revisão Humana)",
  },
  EXECUTOR: {
    actorId: "actor-executor-01",
    role: "EXECUTOR",
    label: "Executor (Liberação Final)",
  },
  AUDITOR: {
    actorId: "actor-auditor-01",
    role: "AUDITOR",
    label: "Auditor (Leitura de Trilha)",
  },
};

export function checkAuthorization(
  role: Role | string | undefined,
  action: ActionName
): { allowed: true } | { allowed: false; code: string; message: string } {
  if (!role || !(role in PERMISSION_MATRIX)) {
    return {
      allowed: false,
      code: "DENY_BY_DEFAULT_UNKNOWN_ROLE",
      message: "Acesso negado por padrão (OWASP Deny by Default): papel não reconhecido.",
    };
  }

  const allowedActions = PERMISSION_MATRIX[role as Role];
  if (!allowedActions.includes(action)) {
    return {
      allowed: false,
      code: "FORBIDDEN_SEGREGATION_OF_DUTIES",
      message: `Ação '${action}' negada no servidor para o papel '${role}' (segregação de funções).`,
    };
  }

  return { allowed: true };
}
