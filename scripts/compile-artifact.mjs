import fs from 'node:fs';
import solc from 'solc';
const source = fs.readFileSync(new URL('../contracts/HashAnchor.sol', import.meta.url), 'utf8');
const settings = { optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } };
const result = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { 'HashAnchor.sol': { content: source } }, settings })));
if (result.errors?.some(e => e.severity === 'error')) throw new Error('Compilation failed');
console.log(JSON.stringify({ compiler: solc.version(), settings, ...result.contracts['HashAnchor.sol'].HashAnchor }));
