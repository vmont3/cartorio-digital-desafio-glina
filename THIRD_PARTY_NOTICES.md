# Componentes e atribuições de terceiros

O código da solução é identificado em `package.json` como `UNLICENSED`: publicar o repositório para avaliação não concede uma licença geral de reutilização fora dos direitos previstos no edital.

## Dependências diretas

| Componente | Uso | Licença declarada |
| --- | --- | --- |
| Next.js 16.5, React 19 | Aplicação e renderização | MIT |
| `@vercel/blob` 2.9 | Persistência privada de sessão e recibo | Apache-2.0 |
| viem 2.58 | Integração com Ethereum Sepolia | MIT |
| Solidity compiler (`solc`) 0.8.39 | Ferramenta de compilação do contrato | MIT |
| Zod 4.6 | Validação das entradas da API | MIT |
| `js-sha3` 0.9 | Cálculo de SHA3-512 | ISC |
| `lucide-react` 0.454 | Ícones da interface | ISC |
| Tailwind CSS 3.4 | Estilos | MIT |
| Vitest 4.1, Vite 6.4 | Testes automatizados | MIT |
| Playwright 1.65 | Verificação de interface | Apache-2.0 |
| `@next/swc-wasm-nodejs` 16.5 | Compilador WebAssembly usado no Windows | Código distribuído pelo projeto Next.js, MIT¹ |

As versões efetivamente resolvidas estão registradas em `package-lock.json`. A base de compatibilidade de navegadores `caniuse-lite` é licenciada sob CC-BY-4.0; sua atribuição original acompanha o pacote.

## Opcional de imagem do Next.js

O Next.js declara Sharp como dependência opcional. Os binários nativos incluídos por Sharp têm licença LGPL; o projeto não usa `next/image` nem a otimização de imagens do Sharp. O comando de instalação Vercel definido em `vercel.json` usa `npm ci --omit=optional`, portanto esses binários opcionais não são instalados na implantação. Os PNGs da Lina são servidos diretamente como arquivos estáticos.

## Lina

As imagens da mascote Lina foram disponibilizadas na seção de recursos do Hacklab Glina para uso opcional nos projetos do evento. A autoria do projeto não é atribuída ao criador da mascote; aplicam-se as condições de uso do material do evento.

¹ O pacote WebAssembly não publica um identificador SPDX próprio no npm; ele é mantido no repositório Next.js, cuja licença upstream é MIT: <https://github.com/vercel/next.js/blob/canary/license.md>.
