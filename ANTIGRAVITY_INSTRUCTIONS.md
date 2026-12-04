# Guia de execução do Cartório Digital

1. Abra a pasta do projeto na IDE e use Node.js 20.9 ou superior.
2. Instale dependências com `npm install` e confira as regras com `npm test` (8 testes).
3. Para explorar a interface, execute `npm run dev` e abra `http://localhost:3000`.
4. Para gravar evidências reais em Ethereum Sepolia, crie `.env.local` a partir de `.env.example` e configure `EVM_RPC_URL`, `EVM_PRIVATE_KEY` e `EVM_CONTRACT_ADDRESS`. Use somente uma carteira de testnet com saldo para gas; mantenha a chave fora do Git e do navegador.
5. Em produção, conecte o projeto Vercel Blob privado e configure as mesmas variáveis EVM como segredos de produção. A demonstração usa armazenamento persistente por sessão.
6. A Lina é um material opcional disponibilizado na seção de recursos do Hacklab Glina. Os arquivos já incluídos em `public/lina/` não precisam ser baixados novamente.

As famílias, documentos, testemunhas e valores são fictícios. A aplicação não transfere ativos nem substitui autenticação ou análise jurídica.
