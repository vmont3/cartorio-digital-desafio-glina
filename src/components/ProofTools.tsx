"use client";

import { useState } from "react";
import { sha3_512 } from "js-sha3";
import type { DocumentEvidence } from "@/lib/types";
import type { AnchorProof } from "@/lib/evm";
import { verifyDossierBundle } from "@/lib/dossier-format";
import type { DossierBundleV1 } from "@/lib/dossier";

type Props = {
  evidences?: DocumentEvidence[];
  dossier?: DossierBundleV1;
  receipt?: AnchorProof;
  busy?: boolean;
};

export function FileIntegrityVerifier({ evidences, busy = false }: Props) {
  const [result, setResult] = useState("");
  const [checking, setChecking] = useState(false);

  async function inspect(file?: File) {
    setResult("");
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setResult("Arquivo acima do limite de 2 MB."); return; }
    setChecking(true);
    try {
      const digest = sha3_512(await file.arrayBuffer());
      const match = evidences?.find(item => item.sha3_512.toLowerCase() === digest);
      if (!match) { setResult(`Não corresponde a nenhuma evidência registrada neste caso. Hash calculado: ${digest}`); return; }
      if (!match.txHashTestnet) { setResult(`Os bytes correspondem à evidência ${match.docType}, mas não há confirmação Sepolia vinculada a ela.`); return; }
      const params = new URLSearchParams({ txHash: match.txHashTestnet });
      const response = await fetch(`/api/verify/${digest}?${params}`);
      const payload = await response.json();
      if (!response.ok || !payload.verified) { setResult(`O hash corresponde ao registro local, mas a transação não foi confirmada pelo verificador: ${payload.error || "sem confirmação"}`); return; }
      setResult(`Arquivo idêntico à evidência ${match.docType}. Transação confirmada no bloco ${payload.blockNumber}, em ${payload.anchoredAt ? new Date(payload.anchoredAt).toLocaleString("pt-BR") : "data indisponível"}.`);
    } catch {
      setResult("Não foi possível concluir a consulta à rede. Tente novamente; nenhuma conclusão sobre o arquivo foi feita.");
    } finally { setChecking(false); }
  }

  return <details className="proof-tool">
    <summary>Conferir se tenho o mesmo arquivo</summary>
    <p>O navegador calcula o hash localmente. O conteúdo não é enviado. Esta conferência detecta se os bytes são iguais aos da evidência registrada; não identifica quem criou o documento, nem confirma sua veracidade ou validade jurídica.</p>
    <label>Escolha um arquivo (máximo 2 MB)<input type="file" disabled={busy || checking} onChange={event => void inspect(event.currentTarget.files?.[0])} /></label>
    <p className="tool-result" role="status" aria-live="polite">{checking ? "Calculando e consultando a transação…" : result}</p>
  </details>;
}

export function DossierProofTools({ dossier, receipt, busy = false }: Props) {
  const [result, setResult] = useState("");
  const [checking, setChecking] = useState(false);

  function download() {
    if (!dossier) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `dossie-${dossier.manifest.caseReference}.json`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function verifyBundle(file?: File) {
    setResult("");
    if (!file) return;
    if (file.size > 1024 * 1024) { setResult("O pacote excede o limite de 1 MB."); return; }
    setChecking(true);
    try {
      const value: unknown = JSON.parse(await file.text());
      if (!verifyDossierBundle(value)) { setResult("O conteúdo do pacote foi alterado ou não segue o formato Cartório Digital v1."); return; }
      if (!value.proof) { setResult("A integridade interna do manifesto confere, mas este pacote não contém uma âncora on-chain confirmada."); return; }
      const params = new URLSearchParams({ txHash: value.proof.txHash, caseId: value.proof.caseId, ruleVersion: value.proof.ruleVersion });
      const response = await fetch(`/api/verify/${value.manifestHash}?${params}`);
      const payload = await response.json();
      if (!response.ok || !payload.verified) { setResult(`O manifesto confere localmente, mas sua transação não foi validada na rede: ${payload.error || "sem confirmação"}`); return; }
      setResult(`Pacote íntegro. O compromisso SHA3-512 corresponde ao evento da transação Sepolia, bloco ${payload.blockNumber}.`);
    } catch { setResult("Arquivo JSON inválido ou consulta indisponível. Nenhuma prova foi validada."); }
    finally { setChecking(false); }
  }

  return <details className="proof-tool" open={Boolean(receipt)}>
    <summary>Dossiê verificável da decisão</summary>
    <p>O manifesto reúne as versões das regras, referências sintéticas, hashes das evidências, confirmações, parecer, contestação, auditoria e cálculo simulado. Um salt aleatório e uma ordem padronizada dos campos geram o compromisso SHA3-512 ancorado. Os dados do manifesto ficam neste pacote, não no contrato.</p>
    {dossier ? <><div className="dossier-steps" aria-label="Como o dossiê vira uma prova"><div><span>01</span><strong>Organizar</strong><small>Contexto e histórico</small></div><div><span>02</span><strong>Comprometer</strong><small>Manifesto + salt</small></div><div><span>03</span><strong>Ancorar</strong><small>Hash na Sepolia</small></div><div><span>04</span><strong>Conferir</strong><small>Pacote + recibo</small></div></div>
      <p><strong>Compromisso:</strong><code className="hash">{dossier.manifestHash}</code></p>
      {receipt ? <p>Âncora confirmada · bloco {receipt.blockNumber} · horário informado pelo bloco, não por uma autoridade de carimbo do tempo.</p> : <p>Este caso ainda não tem confirmação da rede; o pacote não será apresentado como ancorado.</p>}
      <button type="button" onClick={download}>Baixar pacote de prova JSON</button>
      </> : <p>Conclua uma decisão para gerar o dossiê desta sessão.</p>}
    <label>Conferir um pacote JSON<input type="file" accept="application/json,.json" disabled={busy || checking} onChange={event => void verifyBundle(event.currentTarget.files?.[0])} /></label>
    <p className="tool-result" role="status" aria-live="polite">{checking ? "Conferindo o pacote e consultando a Sepolia…" : result}</p>
    <p className="subtle">A transação é assinada pela carteira de serviço da demonstração, não pela pessoa usuária. O contrato registra hashes; não executa a partilha nem transfere ativos.</p>
  </details>;
}
