"use client";
import { useEffect, useState } from "react";
import { sha3_512 } from "js-sha3";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { evaluateCaseDecision, getCaseRequirements, simulateSettlement } from "@/lib/rules";
import { DEMO_ACTORS } from "@/lib/authorization";
import type { AuditLogEntry, SuccessionCase, Role, DestinationChoice } from "@/lib/types";
import type { AnchorProof } from "@/lib/evm";
import { DossierProofTools, FileIntegrityVerifier } from "@/components/ProofTools";
import type { DossierBundleV1 } from "@/lib/dossier";

type Demo = { cases: SuccessionCase[]; audit: AuditLogEntry[]; proofs: Record<string, AnchorProof>; receipts: Record<string, AnchorProof>; dossiers?: Record<string, DossierBundleV1>; network?: { ready: boolean; configured?: boolean; network: string; address?: string; balance?: string; contract?: string }; chainWarning?: string };
const money = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const labels: Record<string, string> = { INDICACAO_ATIVA: "Indicação aberta", EVENTO_COMUNICADO: "Evento comunicado", EM_CONFERENCIA: "Em conferência", AGUARDANDO_REVISAO_HUMANA: "Aguardando parecer", APROVADO_EXECUCAO: "Pronto para liberar", CONTESTADO: "Contestação em análise", EXECUTADO: "Concluído" };

export default function GuidedDemo() {
  const reduceMotion = useReducedMotion();
  const [data, setData] = useState<Demo | null>(null);
  const [selected, setSelected] = useState("CASO-SILVA-001");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [destination, setDestination] = useState<DestinationChoice>("PORTABILIDADE");
  const [note, setNote] = useState("Conferi a evidência e as confirmações independentes. A regra B.3 foi atendida neste cenário fictício.");
  const [hash, setHash] = useState("");
  const [fileLabel, setFileLabel] = useState("");
  const [verification, setVerification] = useState("");
  const [override, setOverride] = useState<Role | "">("");
  const [lookup, setLookup] = useState("SILVA-02");
  const [lookupMessage, setLookupMessage] = useState("");
  const [rows, setRows] = useState<{ syntheticCode: string; displayName: string; percent: string; jurisdiction?: "JURISDICAO_A" | "JURISDICAO_B" }[]>([]);
  const [contestResolutionNote, setContestResolutionNote] = useState("");
  const [family, setFamily] = useState("Família Costa (fictícia)");
  const [country, setCountry] = useState("JURISDICAO_A");
  const [creating, setCreating] = useState(false);
  const c = data?.cases.find(x => x.id === selected) || data?.cases[0];
  const decision = c ? evaluateCaseDecision(c) : null;
  const requirements = c ? getCaseRequirements(c) : null;
  const nextEvidenceType = c && requirements ? requirements.requiredEvidenceTypes.find(type => !c.evidences.some(e => e.docType === type)) : undefined;
  const evidenceComplete = Boolean(c && requirements && requirements.requiredEvidenceTypes.every(type => c.evidences.some(e => e.docType === type)));
  const contestationDeadline = c?.eventReportedAt && requirements ? new Date(new Date(c.eventReportedAt).getTime() + requirements.contestationWindowHours * 60 * 60 * 1000) : null;
  const contestationAvailable = Boolean(c && c.eventReportedAt && !c.contestation && !["EXECUTADO", "REVOGADA"].includes(c.state));
  const preview = c ? simulateSettlement(c, destination) : null;
  const proof = c ? data?.proofs[c.id] : null;
  const receipt = c ? data?.receipts[c.id] : null;
  const dossier = c ? data?.dossiers?.[c.id] : undefined;

  async function load() {
    setBusy("Abrindo sua demonstração"); setError("");
    try { const r = await fetch("/api/demo", { cache: "no-store" }); const json = await r.json(); if (!r.ok) throw new Error(json.error); setData(json); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível abrir a demonstração. Tente novamente."); }
    finally { setBusy(""); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    setRows(c?.beneficiaries.map(b => ({ syntheticCode: b.syntheticCode, displayName: b.displayName, percent: String(b.basisPoints / 100), jurisdiction: b.jurisdiction || c.jurisdiction })) || []);
    setHash(""); setFileLabel(""); setVerification(""); setCreating(false);
  }, [c?.id, c?.instructionVersion]);

  async function act(action: string, role: Role, extra: Record<string, unknown> = {}) {
    if (busy) return;
    if ((action === "create" || action === "replace") && Array.isArray(extra.beneficiaries)) {
      extra = { ...extra, beneficiaries: extra.beneficiaries.map((entry, index) => {
        const beneficiary = entry as { syntheticCode: string; displayName: string; basisPoints: number; jurisdiction?: "JURISDICAO_A" | "JURISDICAO_B" };
        return { ...beneficiary, jurisdiction: beneficiary.jurisdiction || rows[index]?.jurisdiction || (action === "create" ? country : c?.jurisdiction) || "JURISDICAO_A" };
      }) };
    }
    setBusy(action === "evidence" || action === "execute" ? "Aguardando confirmação da rede. Pode levar até 45 segundos" : "Registrando a etapa");
    setError(""); setMessage("");
    try {
      const r = await fetch("/api/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, role: override || role, caseId: c?.id, version: c?.lockVersion, ...extra }) });
      const json = await r.json();
      if (!r.ok) throw new Error(json.error);
      setData(current => ({ ...json, network: current?.network }));
      if (action === "evidence") { setHash(""); setFileLabel(""); }
      setMessage(json.chainWarning || (action === "evidence" || action === "execute" ? "Registro confirmado em Ethereum Sepolia. Abra o comprovante para conferir." : "Etapa registrada. O próximo passo está disponível abaixo."));
      if (action === "create") { setSelected(json.cases.at(-1).id); setCreating(false); }
    } catch (e) { setError(e instanceof Error ? e.message : "Conexão interrompida. Recarregue para conferir o estado antes de repetir."); }
    finally { setBusy(""); }
  }
  async function verify(value: AnchorProof) {
    setBusy("Conferindo o recibo diretamente na rede"); setError(""); setVerification("");
    try { const r = await fetch(`/api/verify/${value.hash}?${new URLSearchParams({ txHash: value.txHash, caseId: value.caseId, ruleVersion: value.ruleVersion })}`); const json = await r.json(); if (!r.ok || !json.verified) throw new Error(json.error || "O recibo não foi validado."); setVerification(`Confirmado na rede: bloco ${json.blockNumber}. O hash e o emissor correspondem ao evento do contrato.`); }
    catch (e) { setError(e instanceof Error ? e.message : "Consulta indisponível. Tente novamente."); }
    finally { setBusy(""); }
  }
  function findBeneficiary() {
    const target = data?.cases.flatMap(item => item.beneficiaries.map(b => ({ b, item }))).find(({ b }) => b.syntheticCode.toUpperCase() === lookup.trim().toUpperCase());
    setLookupMessage(target ? `${target.b.displayName}: ${target.b.basisPoints / 100}% das cotas de ${target.item.familyLabel}. ${target.b.unawareOfBenefit ? "Neste exemplo, o beneficiário ainda não sabia da indicação." : "Indicação localizada."}` : "Nenhuma indicação encontrada. Experimente SILVA-02 ou OLIV-01.");
    if (target) setSelected(target.item.id);
  }
  const roleButton = (text: string, action: string, role: Role, disabled = false, extra: Record<string, unknown> = {}) => <button disabled={Boolean(busy) || disabled} onClick={() => void act(action, role, extra)}>{text}</button>;

  return <main className="demo-shell">
    <header className="demo-top"><a href="/" className="brand">VMONT <span>/ CARTÓRIO DIGITAL</span></a><nav aria-label="Navegação principal"><a href="/apresentacao.html">Apresentação</a><a href="#verificar">Conferir registro</a><a href="https://github.com/vmont3/cartorio-digital-quantum-cert" target="_blank" rel="noreferrer">Código</a></nav></header>
    <section className="demo-intro"><div><p className="eyebrow">SUCESSÃO DE COTAS · HACKLAB GLINA / D–6</p><h1>Uma decisão clara.<br /><em>Um registro verificável.</em></h1><p>Descubra quem foi indicado, confira as condições e acompanhe a liberação. Você experimenta cada papel com dados fictícios, sem conta, senha ou carteira.</p><p className="subtle">Idealização e autoria: Vinicius Monteiro · Vmont</p></div><aside className="lina-guide"><img src="/lina/explicando.png" width="190" height="190" alt="Lina, anfitriã da demonstração" /><p>Eu acompanho você. Escolha uma família e avance pelos passos. Os registros na rede são reais; os documentos e valores são de demonstração.</p></aside></section>
    <div className="network-line"><span className={data?.network?.ready ? "network-dot ready" : "network-dot"} />{!data?.network ? "Verificando disponibilidade da rede" : data.network.ready ? "Ethereum Sepolia disponível" : data.network.configured ? "Sepolia indisponível no momento · tente atualizar" : "Sepolia não configurada nesta demonstração"}<span>Sessão individual · seus testes não alteram os de outras pessoas</span><button className="text-button" disabled={Boolean(busy)} onClick={() => void load()}>Atualizar</button></div>
    <AnimatePresence mode="wait" initial={false}><motion.div key={busy || message || "idle"} role="status" aria-live="polite" className={busy || message ? "notice" : ""} initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : -4 }} transition={{ duration: reduceMotion ? 0 : 0.18 }}>{busy || message}</motion.div></AnimatePresence>
    {error && <div role="alert" className="notice error">{error}<button className="text-button" onClick={() => void load()} disabled={Boolean(busy)}>Conferir estado atual</button></div>}
    {!data && !busy && <button onClick={() => void load()}>Abrir demonstração</button>}
    {data && c && <>
      <section className="family-grid" aria-label="Escolha um cenário">{data.cases.map(item => <button key={item.id} className={`family ${item.id === c.id ? "selected" : ""}`} aria-pressed={item.id === c.id} onClick={() => { setSelected(item.id); setMessage(""); setError(""); }}><span className="eyebrow">{item.jurisdiction === "JURISDICAO_A" ? "01 / AURORA" : "02 / BOREAL"}</span><strong>{item.familyLabel.split(" · ")[0]}</strong><span>{item.jurisdiction === "JURISDICAO_A" ? "Duas confirmações independentes" : "Duas confirmações e parecer do analista"}</span><small>{labels[item.state]}</small></button>)}</section>
      <details className="panel"><summary>Descobrir uma indicação pelo código do beneficiário</summary><p>Imagine que você ainda não sabe que foi indicado. Este código é fictício e já está disponível para o teste.</p><div className="inline-form"><label>Código<input value={lookup} onChange={e => setLookup(e.target.value)} /></label><button onClick={findBeneficiary}>Consultar indicação</button></div><p role="status">{lookupMessage}</p></details>
      <section className="panel"><div className="section-heading"><div><p className="eyebrow">ANTES DO EVENTO</p><h2>A indicação e seu histórico</h2></div><span>Versão {c.instructionVersion} · {c.totalQuotas} cotas</span></div><div className="allocation">{c.beneficiaries.map(b => <div key={b.id}><span>{b.displayName}</span><strong>{b.basisPoints / 100}%</strong><small>{b.syntheticCode}</small></div>)}</div><details><summary>Consultar versões anteriores ({c.previousVersions.length})</summary>{c.previousVersions.length ? c.previousVersions.map(v => <p key={v.version}>Versão {v.version}: {v.beneficiaries.map(b => `${b.displayName} (${b.basisPoints / 100}%)`).join(", ")}. Substituída em {new Date(v.revokedAt).toLocaleDateString("pt-BR")}.</p>) : <p>Esta é a primeira indicação.</p>}</details><details><summary>Cadastrar outra família ou alterar uma indicação</summary><p>O titular pode alterar a distribuição antes de comunicar o evento. Depois disso, a indicação fica bloqueada para preservar a análise.</p><label><input type="checkbox" checked={creating} onChange={e => setCreating(e.target.checked)} /> Cadastrar uma nova família</label>{creating && <div className="inline-form"><label>Família fictícia<input value={family} onChange={e => setFamily(e.target.value)} maxLength={80} /></label><label>País fictício<select value={country} onChange={e => setCountry(e.target.value)}><option value="JURISDICAO_A">Aurora</option><option value="JURISDICAO_B">Boreal</option></select></label></div>}{rows.map((row, i) => <div className="edit-row" key={i}><label>Nome fictício<input value={row.displayName} onChange={e => setRows(rows.map((x, j) => i === j ? { ...x, displayName: e.target.value } : x))} /></label><label>Código<input value={row.syntheticCode} onChange={e => setRows(rows.map((x, j) => i === j ? { ...x, syntheticCode: e.target.value } : x))} /></label><label>Percentual<input type="number" min="0.01" max="100" step="0.01" value={row.percent} onChange={e => setRows(rows.map((x, j) => i === j ? { ...x, percent: e.target.value } : x))} /></label><button className="text-button" aria-label={`Remover beneficiário ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => i !== j))}>Remover</button></div>)}<p>Total: {rows.reduce((sum, row) => sum + Number(row.percent || 0), 0).toFixed(2)}%</p><div className="actions"><button className="secondary" onClick={() => setRows([...rows, { displayName: "Pessoa fictícia", syntheticCode: `DEMO-${rows.length + 1}`, percent: "0" }])}>Adicionar beneficiário</button>{roleButton(creating ? "Criar indicação" : "Salvar nova versão", creating ? "create" : "replace", "TITULAR", !creating && c.state !== "INDICACAO_ATIVA", { familyLabel: family, jurisdiction: country, beneficiaries: rows.map(r => ({ syntheticCode: r.syntheticCode, displayName: r.displayName, basisPoints: Math.round(Number(r.percent) * 100) })) })}</div></details></section>
      <section className="journey" aria-label="Percurso de avaliação">
        <article className="panel step"><span className="step-number">01</span><div><p className="eyebrow">BENEFICIÁRIO</p><h2>Comunicar o evento</h2><p>O beneficiário informa que a análise sucessória deve começar. Isso preserva a versão da indicação que será examinada.</p>{roleButton(c.eventReportedAt ? "Evento comunicado" : "Comunicar evento fictício", "report", "BENEFICIARIO", c.state !== "INDICACAO_ATIVA")}</div></article>
        <article className="panel step"><span className="step-number">02</span><div><p className="eyebrow">BENEFICIÁRIO · HASH E REGISTRO</p><h2>Registrar as evidências</h2><p>O arquivo não sai do navegador. Registre cada documento exigido pelo cenário; Boreal pede comprovação de vínculo e termo de conferência. O hash vai para Sepolia quando a rede está disponível, com aviso claro caso a rede não confirme o registro.</p><details><summary>Usar um arquivo fictício próprio (opcional)</summary><label>Arquivo de até 2 MB<input type="file" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 2 * 1024 * 1024) { setError("Escolha um arquivo de até 2 MB."); return; } setHash(sha3_512(await file.arrayBuffer())); setFileLabel(file.name); }} /></label><p>{fileLabel ? `Hash calculado sobre os bytes do arquivo: ${fileLabel}` : "Nenhum arquivo é necessário para completar o teste."}</p>{hash && <code className="hash">{hash}</code>}</details>{nextEvidenceType && roleButton(data.network?.ready ? `Registrar ${nextEvidenceType === "TERMO_CONFERENCIA" ? "termo de conferência" : "comprovação de vínculo"} e ancorar em Sepolia` : `Registrar ${nextEvidenceType === "TERMO_CONFERENCIA" ? "termo de conferência" : "comprovação de vínculo"} na demonstração`, "evidence", "BENEFICIARIO", !c.eventReportedAt || c.state === "CONTESTADO", { ...(hash ? { hash } : {}), docType: nextEvidenceType })}{evidenceComplete && <p>Todos os documentos obrigatórios deste cenário estão registrados.</p>}{c.evidences.filter(e => e.txHashTestnet).map(e => <p key={e.id}><a target="_blank" rel="noreferrer" href={`https://sepolia.etherscan.io/tx/${e.txHashTestnet}`}>Conferir {e.docType === "TERMO_CONFERENCIA" ? "termo de conferência" : "comprovação de vínculo"} na rede</a></p>)}{proof && c.evidences.length > 0 && <p><a target="_blank" rel="noreferrer" href={proof.explorerUrl}>Abrir transação mais recente da evidência</a></p>}</div></article>
        <article className="panel step"><span className="step-number">03</span><div><p className="eyebrow">TESTEMUNHAS E ANALISTA</p><h2>Conferir os requisitos</h2><p>O cenário demonstra confirmação por duas entre três pessoas de confiança. Em Boreal, um analista também precisa justificar o parecer.</p><div className="actions">{roleButton("Confirmar como testemunha 1", "witness1", "TESTEMUNHA_1", !evidenceComplete || !c.eventReportedAt || c.witnessConfirmations.some(w => w.witnessActorId === DEMO_ACTORS.TESTEMUNHA_1.actorId) || c.state === "CONTESTADO")}{roleButton("Confirmar como testemunha 2", "witness2", "TESTEMUNHA_2", !evidenceComplete || !c.eventReportedAt || c.witnessConfirmations.some(w => w.witnessActorId === DEMO_ACTORS.TESTEMUNHA_2.actorId) || c.state === "CONTESTADO")}{roleButton("Confirmar como testemunha 3", "witness3", "TESTEMUNHA_3", !evidenceComplete || !c.eventReportedAt || c.witnessConfirmations.some(w => w.witnessActorId === DEMO_ACTORS.TESTEMUNHA_3.actorId) || c.state === "CONTESTADO")}</div><p>{c.witnessConfirmations.length} de 2 confirmações necessárias; há 3 guardiões disponíveis.</p>{c.jurisdiction === "JURISDICAO_B" && <><label>Parecer do analista<textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} /></label><div className="actions">{roleButton("Aprovar com parecer", "review", "ANALISTA", c.witnessConfirmations.length < 2 || ["EXECUTADO", "CONTESTADO"].includes(c.state), { note })}{roleButton("Recusar com parecer", "reject", "ANALISTA", c.witnessConfirmations.length < 2 || ["EXECUTADO", "CONTESTADO"].includes(c.state), { note })}</div></>}{c.analystReview && <blockquote>{c.analystReview.decision === "APPROVED" ? "Aprovado" : "Recusado"}: {c.analystReview.note}</blockquote>}<p className="decision">{decision?.jurisdictionRuleValid.detail}</p></div></article>
        <article className="panel step"><span className="step-number">04</span><div><p className="eyebrow">EXECUTOR</p><h2>Escolher o destino</h2><p>Portabilidade mantém as cotas. Resgate calcula o valor de saída e a taxa do cenário. A decisão recebe um registro real; não há dinheiro real ou transferência de ativos.</p><label>Destino<select value={destination} onChange={e => setDestination(e.target.value as DestinationChoice)} disabled={c.state === "EXECUTADO"}><option value="PORTABILIDADE">Portabilidade · manter cotas</option><option value="RESGATE">Resgate · calcular saída</option></select></label>{preview && <div className="numbers"><div><span>Valor fictício</span><strong>{money(preview.grossAmountBrl)}</strong></div><div><span>Taxa do cenário</span><strong>{money(preview.penaltyBrl)}</strong></div><div><span>Resultado</span><strong>{money(preview.netAmountBrl)}</strong></div></div>}<p>{preview?.formulaText}</p>{roleButton(c.execution ? "Decisão registrada" : "Concluir e registrar decisão", "execute", "EXECUTOR", !decision?.canExecuteNow, { destination })}{!decision?.canExecuteNow && !c.execution && <p className="subtle">Complete as etapas anteriores para liberar esta ação.</p>}{c.execution && <div className="result"><h3>Resultado da partilha</h3>{c.execution.distribution.map(b => <p key={b.syntheticCode}>{b.displayName} · {b.percent}% <strong>{money(b.netShareBrl)}</strong></p>)}<p>Total líquido: {money(c.execution.netAmountBrl)} · {c.execution.destination === "RESGATE" ? "Resgate" : "Portabilidade"}</p>{receipt && <a href={receipt.explorerUrl} target="_blank" rel="noreferrer">Conferir a transação da decisão</a>}</div>}</div></article>
      </section>
      <section id="verificar" className="panel"><p className="eyebrow">05 / PROVA E AUDITORIA</p><h2>Confira por conta própria</h2><p>A consulta lê o recibo da transação e confere o evento do contrato. Um hash confirma o registro; a autenticidade jurídica depende de análise externa.</p>{[proof && c.evidences.length ? proof : null, receipt].filter(Boolean).map(p => <div className="proof" key={p!.txHash}><strong>{p!.destination === "EVIDENCE" ? "Evidência documental" : "Decisão de liberação"}</strong><code className="hash">{p!.hash}</code><span>Bloco {p!.blockNumber}</span><div className="actions"><a href={p!.explorerUrl} target="_blank" rel="noreferrer">Ver no explorador</a><button className="secondary" disabled={Boolean(busy)} onClick={() => void verify(p!)}>Conferir recibo na rede</button></div></div>)}{!proof && !receipt && <p>Os comprovantes aparecerão aqui depois do registro.</p>}<p role="status">{verification}</p><details><summary>Trilha das ações desta sessão ({data.audit.length})</summary><ol className="audit">{data.audit.map(log => <li key={log.id}><time>{new Date(log.timestamp).toLocaleTimeString("pt-BR")}</time><span>{log.action.replaceAll("_", " ")} · {log.actorRole}<small>{log.reasonCode} · {log.outcome === "ALLOWED" ? "Permitido" : "Bloqueado"}</small></span></li>)}</ol></details></section>
      <details className="panel"><summary>Explorar bloqueios, regras e papéis</summary><p>Uma contestação interrompe o caso. Para continuar outro cenário, escolha outra família ou reinicie a sessão.</p><div className="actions">{roleButton("Contestar este caso", "contest", "BENEFICIARIO", c.state === "EXECUTADO", { note: "Divergência fictícia apresentada pelo beneficiário." })}{roleButton("Reiniciar somente minha demonstração", "reset", "BENEFICIARIO")}</div><label>Papel para testes de permissão<select value={override} onChange={e => setOverride(e.target.value as Role | "")}><option value="">Usar o papel indicado em cada etapa</option>{Object.values(DEMO_ACTORS).map(actor => <option key={actor.role} value={actor.role}>{actor.label}</option>)}</select></label><p>Escolha “Beneficiário” e tente aprovar um parecer para observar a recusa do servidor. O seletor representa pessoas fictícias; não é um mecanismo de identidade real.</p><div className="country-compare"><p><strong>Aurora / A:</strong> evidência, duas confirmações e ausência de contestação. Resgate: 1,5% de taxa fictícia.</p><p><strong>Boreal / B:</strong> acrescenta parecer obrigatório do analista. Resgate: 2% de taxa fictícia. Portabilidade: 0% nos dois cenários.</p></div></details>
    </>}
    {data && c && <section className="panel proof-lab" aria-label="Ferramentas para conferir as provas">
      <p className="eyebrow">06 / INTEGRIDADE E DOSSIÊ</p>
      <h2>O que, exatamente, fica provado?</h2>
      <p>Imagine montar um envelope de conferência: primeiro tiramos uma impressão digital do arquivo; depois descrevemos o caminho percorrido; por fim, registramos na rede a impressão digital dessa ficha completa.</p>
      <div className="bit-explainer"><p><strong>1 · O arquivo</strong><span>SHA3-512 cria uma impressão digital dos bytes. Se um único byte mudar, o resultado muda.</span></p><p><strong>2 · A ficha</strong><span>O manifesto relaciona versões das regras, evidências, confirmações, parecer e cálculo.</span></p><p><strong>3 · O compromisso</strong><span>Os campos são ordenados sempre do mesmo jeito. Um salt aleatório é acrescentado; ele não é senha, assinatura nem criptografia.</span></p><p><strong>4 · A âncora</strong><span>Sepolia registra o hash da ficha. O pacote JSON permite refazer a conta e conferir a transação.</span></p></div>
      <p className="subtle">O horário exibido vem do bloco, não de uma autoridade certificadora. A rede não revela a ficha a partir do hash. Isso não prova quem criou o arquivo, sua origem, veracidade ou validade jurídica. O contrato não autentica participantes nem transfere valores.</p>
      <FileIntegrityVerifier evidences={c.evidences} busy={Boolean(busy)} />
      <DossierProofTools dossier={dossier} receipt={receipt || undefined} busy={Boolean(busy)} />
    </section>}
    {data && c && requirements && <>
      <section className="panel">
        <p className="eyebrow">REGRAS ENTRE JURISDIÇÕES</p>
        <h2>Uma análise considera o país da estrutura e o de cada beneficiário</h2>
        <p>Estrutura: {c.jurisdiction === "JURISDICAO_A" ? "Aurora" : "Boreal"}. Regras combinadas: {requirements.ruleVersions.map(item => `${item.jurisdiction} ${item.version}`).join(" + ")}.</p>
        <p>{requirements.isCrossBorder ? "Há beneficiários em jurisdição diferente da estrutura. Aplicamos a união de documentos, o maior quórum exigido e revisão humana quando qualquer regra aplicável a requer." : "Neste caso, estrutura e beneficiários estão na mesma jurisdição."} O prazo de contestação usa o menor prazo entre as regras fictícias aplicáveis ({requirements.contestationWindowHours} horas, contado da comunicação do evento). Taxa de resgate e portabilidade seguem a jurisdição da estrutura.</p>
        <div className="country-compare">{c.beneficiaries.map((beneficiary, index) => <p key={beneficiary.id}>{beneficiary.displayName}: {(beneficiary.jurisdiction || c.jurisdiction) === "JURISDICAO_A" ? "Aurora" : "Boreal"} · {beneficiary.basisPoints / 100}%</p>)}</div>
        {c.state === "INDICACAO_ATIVA" && <>
          <p>Antes do evento, você pode testar outro país por beneficiário. A atualização cria uma nova versão da indicação.</p>
          {rows.map((row, index) => <label key={`${row.syntheticCode}-${index}`}>País de {row.displayName || `beneficiário ${index + 1}`}<select value={row.jurisdiction || c.jurisdiction} onChange={event => setRows(rows.map((item, itemIndex) => itemIndex === index ? { ...item, jurisdiction: event.target.value as "JURISDICAO_A" | "JURISDICAO_B" } : item))}><option value="JURISDICAO_A">Aurora</option><option value="JURISDICAO_B">Boreal</option></select></label>)}
          {roleButton("Salvar países e distribuição", "replace", "TITULAR", rows.length === 0, { beneficiaries: rows.map(row => ({ syntheticCode: row.syntheticCode, displayName: row.displayName, basisPoints: Math.round(Number(row.percent) * 100), jurisdiction: row.jurisdiction || c.jurisdiction })) })}
        </>}
        {requirements.isCrossBorder && c.jurisdiction === "JURISDICAO_A" && <div>
          <p>A jurisdição do beneficiário Boreal exige revisão humana conjunta após o quórum de {requirements.requiredIndependentConfirmations} testemunhas.</p>
          <label>Parecer do analista<textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500} /></label>
          <div className="actions">{roleButton("Aprovar com parecer", "review", "ANALISTA", c.witnessConfirmations.length < requirements.requiredIndependentConfirmations || ["EXECUTADO", "CONTESTADO"].includes(c.state), { note })}{roleButton("Recusar com parecer", "reject", "ANALISTA", c.witnessConfirmations.length < requirements.requiredIndependentConfirmations || ["EXECUTADO", "CONTESTADO"].includes(c.state), { note })}</div>
        </div>}
      </section>
      <section className="panel">
        <p className="eyebrow">CONTESTAÇÃO COM PRAZO E RESOLUÇÃO</p>
        <h2>O prazo é aplicado pelo servidor</h2>
        {contestationDeadline && <p>Prazo: {requirements.contestationWindowHours} horas após a comunicação · encerra em {contestationDeadline.toLocaleString("pt-BR")}.</p>}
        {!c.eventReportedAt && <p>O prazo começa quando o evento fictício é comunicado.</p>}
        {c.contestation && <p>Estado: {c.contestation.status === "OPEN" ? "aguarda analista" : c.contestation.status === "DISMISSED" ? "contestação rejeitada; fluxo retomado" : "contestação acolhida; liberação permanece bloqueada"}. {c.contestation.resolutionNote}</p>}
        {c.contestation?.status === "OPEN" && <>
          <label>Fundamentação da resolução<textarea value={contestResolutionNote} onChange={event => setContestResolutionNote(event.target.value)} maxLength={500} /></label>
          <div className="actions">{roleButton("Rejeitar contestação e retomar análise", "resolveContest", "ANALISTA", contestResolutionNote.trim().length < 10, { resolution: "DISMISSED", note: contestResolutionNote })}{roleButton("Acolher contestação e manter bloqueio", "resolveContest", "ANALISTA", contestResolutionNote.trim().length < 10, { resolution: "UPHELD", note: contestResolutionNote })}</div>
        </>}
        {!c.contestation && <>{roleButton("Abrir contestação", "contest", "BENEFICIARIO", !contestationAvailable, { note: "Divergência fictícia apresentada pelo beneficiário." })}{contestationDeadline && Date.now() > contestationDeadline.getTime() && <p role="status">O prazo estimado terminou. O servidor valida a data oficial do evento e recusará novas contestações se a janela tiver expirado.</p>}</>}
      </section>
    </>}
    <footer>Vinicius Monteiro · Vmont<br />Protótipo D–6 · Dados e regras fictícios · Rede de teste Ethereum Sepolia<br /><a href="/apresentacao.html">Conheça a proposta e os limites</a></footer>
  </main>;
}
