import { createPublicClient, createWalletClient, http, parseAbi, type Hex, formatEther, decodeEventLog } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { readRecord, writeRecord, withLease } from "./persistence";

export const HASH_ANCHOR_ABI = parseAbi([
  "function anchorHash(string documentHash, string caseId, string ruleVersion, string destination) returns (bytes32)",
  "event HashAnchored(string documentHash, bytes32 indexed caseHash, string caseId, string ruleVersion, string destination, uint256 anchoredAt, address indexed anchoredBy)",
]);
const contract = process.env.EVM_CONTRACT_ADDRESS?.trim() as Hex | undefined;
const privateKey = () => process.env.EVM_PRIVATE_KEY?.trim() as Hex | undefined;
const transport = () => http(process.env.EVM_RPC_URL?.trim() || "https://ethereum-sepolia-rpc.publicnode.com", { timeout: 10000, retryCount: 1 });
const client = () => createPublicClient({ chain: sepolia, transport: transport() });
export const isEvmConfigured = () => Boolean(contract && privateKey());
export type AnchorProof = { hash: string; txHash: Hex; blockNumber: string; anchoredAt?: string; caseId: string; ruleVersion: string; destination: string; network: string; explorerUrl: string; signer: string };

export async function chainStatus() {
  if (!isEvmConfigured()) return { configured: false, network: "Ethereum Sepolia", ready: false };
  const account = privateKeyToAccount(privateKey()!);
  const rpc = client();
  const [chainId, balance, bytecode] = await Promise.all([rpc.getChainId(), rpc.getBalance({ address: account.address }), rpc.getBytecode({ address: contract! })]);
  return { configured: true, ready: chainId === sepolia.id && balance > BigInt(100000000000000) && Boolean(bytecode && bytecode !== "0x"), chainId, network: "Ethereum Sepolia", address: account.address, balance: formatEther(balance), contract };
}

export async function anchorHashOnChain(input: { documentHash: string; caseId: string; ruleVersion: string; destination: string }): Promise<AnchorProof> {
  if (!isEvmConfigured()) throw new Error("EVM_NOT_CONFIGURED: A rede de testes precisa ser configurada pelo autor.");
  if (!/^[0-9a-f]{128}$/i.test(input.documentHash)) throw new Error("INVALID_SHA3_512");
  const hash = input.documentHash.toLowerCase();
  return withLease("signer", async () => {
    const key = `proof-${hash}`;
    const existing = await readRecord<AnchorProof>(key);
    if (existing && existing.value.caseId === input.caseId) return existing.value;
    const account = privateKeyToAccount(privateKey()!);
    const rpc = client();
    if (await rpc.getChainId() !== sepolia.id) throw new Error("WRONG_CHAIN: O RPC precisa estar em Ethereum Sepolia.");
    const budgetKey = `budget-${new Date().toISOString().slice(0, 10)}`;
    const budget = await readRecord<{ count: number }>(budgetKey);
    if ((budget?.value.count || 0) >= 40) throw new Error("DAILY_LIMIT: Limite diário de demonstrações atingido. As provas já registradas continuam disponíveis.");
    await writeRecord(budgetKey, { count: (budget?.value.count || 0) + 1 }, budget?.etag);
    const wallet = createWalletClient({ account, chain: sepolia, transport: transport() });
    const pending = await readRecord<{ txHash: Hex }>(`pending-${hash}-${input.caseId}`);
    const txHash = pending?.value.txHash || await wallet.writeContract({ address: contract!, abi: HASH_ANCHOR_ABI, functionName: "anchorHash", args: [hash, input.caseId, input.ruleVersion, input.destination] });
    if (!pending) await writeRecord(`pending-${hash}-${input.caseId}`, { txHash });
    const receipt = await rpc.waitForTransactionReceipt({ hash: txHash, timeout: 45000 });
    if (receipt.status !== "success") throw new Error("TRANSACTION_REVERTED: A transação não foi confirmada com sucesso.");
    const anchorLog = receipt.logs.find(log => {
      if (log.address.toLowerCase() !== contract!.toLowerCase()) return false;
      try {
        const decoded = decodeEventLog({ abi: HASH_ANCHOR_ABI, data: log.data, topics: log.topics });
        return decoded.args.documentHash.toLowerCase() === hash && decoded.args.caseId === input.caseId;
      } catch { return false; }
    });
    if (!anchorLog) throw new Error("ANCHOR_EVENT_MISSING: O recibo não contém o evento esperado do contrato.");
    const anchorEvent = decodeEventLog({ abi: HASH_ANCHOR_ABI, data: anchorLog.data, topics: anchorLog.topics });
    const proof: AnchorProof = { hash, txHash, blockNumber: receipt.blockNumber.toString(), anchoredAt: new Date(Number(anchorEvent.args.anchoredAt) * 1000).toISOString(), caseId: input.caseId, ruleVersion: input.ruleVersion, destination: input.destination, network: "Ethereum Sepolia", explorerUrl: `https://sepolia.etherscan.io/tx/${txHash}`, signer: account.address };
    await writeRecord(key, proof, existing?.etag);
    return proof;
  });
}

export async function findHashOnChain(hash: string, txHashValue?: string, expectedCaseId?: string) {
  if (!/^[0-9a-f]{128}$/i.test(hash)) return { validFormat: false, verified: false, error: "Informe os 128 caracteres do hash SHA3-512." };
  if (txHashValue) {
    if (!/^0x[0-9a-f]{64}$/i.test(txHashValue)) return { validFormat: false, verified: false, error: "O identificador da transação não tem formato válido." };
    if (!isEvmConfigured()) return { validFormat: true, verified: false, error: "Verificador on-chain sem configuração para esta rede." };
    const txHash = txHashValue as Hex;
    const receipt = await client().getTransactionReceipt({ hash: txHash });
    const account = privateKeyToAccount(privateKey()!);
    const match = receipt.status === "success" ? receipt.logs.find(log => {
      if (log.address.toLowerCase() !== contract?.toLowerCase()) return false;
      try {
        const decoded = decodeEventLog({ abi: HASH_ANCHOR_ABI, data: log.data, topics: log.topics });
        return decoded.args.documentHash.toLowerCase() === hash.toLowerCase()
          && decoded.args.anchoredBy.toLowerCase() === account.address.toLowerCase()
          && (!expectedCaseId || decoded.args.caseId === expectedCaseId);
      } catch { return false; }
    }) : undefined;
    if (!match) return { validFormat: true, verified: false, error: "A transação não contém uma âncora confirmada para este hash e contexto." };
    const decoded = decodeEventLog({ abi: HASH_ANCHOR_ABI, data: match.data, topics: match.topics });
    const proof: AnchorProof = { hash: hash.toLowerCase(), txHash, blockNumber: receipt.blockNumber.toString(), anchoredAt: new Date(Number(decoded.args.anchoredAt) * 1000).toISOString(), caseId: decoded.args.caseId, ruleVersion: decoded.args.ruleVersion, destination: decoded.args.destination, network: "Ethereum Sepolia", explorerUrl: `https://sepolia.etherscan.io/tx/${txHash}`, signer: decoded.args.anchoredBy };
    return { validFormat: true, verified: true, ...proof, txHashTestnet: txHash, personalDataExposed: false, source: "onchain" };
  }
  const indexed = await readRecord<AnchorProof>(`proof-${hash.toLowerCase()}`);
  if (!indexed) return { validFormat: true, verified: false, error: "Registro não encontrado no índice desta demonstração. Isso não afirma ausência em toda a rede." };
  const proof = indexed.value;
  const receipt = await client().getTransactionReceipt({ hash: proof.txHash });
  const verified = receipt.status === "success" && receipt.logs.some(log => {
    if (log.address.toLowerCase() !== contract?.toLowerCase()) return false;
    try {
      const decoded = decodeEventLog({ abi: HASH_ANCHOR_ABI, data: log.data, topics: log.topics });
      return decoded.args.documentHash.toLowerCase() === hash.toLowerCase() && decoded.args.anchoredBy.toLowerCase() === proof.signer.toLowerCase() && decoded.args.caseId === proof.caseId;
    } catch { return false; }
  });
  return { validFormat: true, verified, ...proof, txHashTestnet: proof.txHash, personalDataExposed: false, source: "onchain" };
}
