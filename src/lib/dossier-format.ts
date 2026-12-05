import { sha3_512 } from "js-sha3";
import type { DossierBundleV1, DossierManifestV1 } from "./dossier";

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonicalValue(item)]));
  return value;
}

export function canonicalJson(value: unknown): string { return JSON.stringify(canonicalValue(value)); }
export function hashDossierManifest(manifest: DossierManifestV1, salt: string): string {
  if (!/^[a-f0-9]{64}$/i.test(salt)) throw new Error("INVALID_DOSSIER_SALT");
  return sha3_512(`cartorio-digital:dossier:v1:${salt.toLowerCase()}:${canonicalJson(manifest)}`);
}
export function verifyDossierBundle(value: unknown): value is DossierBundleV1 {
  if (!value || typeof value !== "object") return false;
  const bundle = value as Partial<DossierBundleV1>;
  if (bundle.schema !== "cartorio-digital.proof-bundle/v1" || bundle.algorithm !== "SHA3-512" || typeof bundle.salt !== "string" || typeof bundle.manifestHash !== "string" || !bundle.manifest || typeof bundle.manifest !== "object") return false;
  const manifest = bundle.manifest as Partial<DossierManifestV1>;
  if (manifest.schema !== "cartorio-digital.decision-dossier/v1" || typeof manifest.caseReference !== "string" || !Array.isArray(manifest.rules) || !Array.isArray(manifest.beneficiaries) || !Array.isArray(manifest.evidence) || !Array.isArray(manifest.auditTrail) || !manifest.simulatedSettlement || typeof manifest.simulatedSettlement !== "object") return false;
  if (bundle.proof && (typeof bundle.proof !== "object" || !/^0x[0-9a-f]{64}$/i.test(bundle.proof.txHash) || typeof bundle.proof.caseId !== "string" || typeof bundle.proof.ruleVersion !== "string")) return false;
  try { return hashDossierManifest(bundle.manifest, bundle.salt) === bundle.manifestHash; }
  catch { return false; }
}
