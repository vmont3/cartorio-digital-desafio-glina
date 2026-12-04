import fs from "node:fs";
import solc from "solc";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  publicActions,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const source = fs.readFileSync(new URL("../contracts/HashAnchor.sol", import.meta.url), "utf8");
const input = {
  language: "Solidity",
  sources: { "HashAnchor.sol": { content: source } },
  settings: { optimizer: { enabled: true, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
};
const compiled = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = compiled.errors?.filter((error) => error.severity === "error") ?? [];
if (errors.length) throw new Error(errors.map((error) => error.formattedMessage).join("\n"));

const artifact = compiled.contracts["HashAnchor.sol"].HashAnchor;
const rpcUrl = process.env.EVM_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const privateKey = process.env.EVM_PRIVATE_KEY;
if (!privateKey) throw new Error("EVM_PRIVATE_KEY ausente. Use node --env-file=.env.local scripts/deploy-anchor.mjs");

const account = privateKeyToAccount(privateKey);
const publicClient = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain: sepolia, transport: http(rpcUrl) }).extend(publicActions);
const balance = await publicClient.getBalance({ address: account.address });
if (balance === 0n) throw new Error(`Carteira sem Sepolia ETH: ${account.address}`);

console.log(`Deploying from ${account.address} with ${balance} wei`);
const hash = await walletClient.deployContract({ abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}` });
console.log(`Deployment tx: ${hash}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
if (!receipt.contractAddress) throw new Error("A transação não retornou endereço de contrato");
console.log(`Contract: ${receipt.contractAddress}`);
console.log(`Explorer: https://sepolia.etherscan.io/address/${receipt.contractAddress}`);
