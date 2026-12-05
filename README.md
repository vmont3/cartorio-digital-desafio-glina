<p align="center"><img src="docs/readme/abertura.svg" width="1200" alt="Cartório Digital: uma sucessão precisa deixar um caminho verificável." /></p>

<p align="center"><strong>Idealização e autoria</strong><br />Vinicius Monteiro<br /><sub>Participação individual · Vmont</sub></p>

<p align="center"><a href="https://github.com/vmont3/cartorio-digital-quantum-cert">Código-fonte</a> · <a href="https://cartorio-digital-quantum-cert.vercel.app/">Experimentar a demonstração</a> · <a href="https://cartorio-digital-quantum-cert.vercel.app/apresentacao.html">Assistir à apresentação</a></p>

## A proposta

Na sucessão de cotas, registrar uma informação não resolve toda a questão. É preciso saber quem pode agir, quais evidências foram apresentadas e por que uma decisão foi permitida — ou recusada.

O **Cartório Digital** é um protótipo para o desafio D–6 do Hacklab Glina. Ele conduz o avaliador, sem cadastro ou senha, por duas famílias e jurisdições fictícias. A ideia é tornar um processo complexo compreensível e deixar cada etapa passível de conferência.

<p align="center"><img src="docs/readme/percurso.svg" width="1100" alt="Três perguntas independentes: o conteúdo corresponde ao hash, os requisitos da jurisdição foram cumpridos e o perfil pode agir?" /></p>

Integridade, regra e autorização são verificações diferentes. Um hash em Ethereum Sepolia ajuda a verificar que determinado valor foi registrado; não prova que um documento seja verdadeiro nem aprova uma sucessão. A decisão continua sujeita aos requisitos do cenário e à análise humana.

## Percurso da demonstração

1. **Indicar beneficiários.** Distribua cotas e veja o histórico de versões. Alterações ficam bloqueadas depois da comunicação do evento.
2. **Comunicar e comprovar.** Comunique um evento fictício, selecione um arquivo opcional e calcule seu SHA3-512 no navegador. O arquivo não é enviado ao servidor; só o hash é usado na transação.
3. **Conferir requisitos.** Registre os documentos pedidos pelo cenário e receba confirmações de duas entre três testemunhas. Boreal exige também termo de conferência e parecer de analista; um parecer negativo bloqueia a liberação.
4. **Decidir e auditar.** Simule portabilidade ou resgate, consulte a divisão calculada e confira o hash da decisão na rede. Valores e movimentação financeira são simulados.

Os papéis do seletor representam participantes fictícios para fins didáticos. Não são contas autenticadas e não comprovam identidade. A interface oferece um percurso guiado; também é possível testar recusas escolhendo um papel incompatível. Se Sepolia estiver indisponível, o fluxo convencional continua e informa que nenhuma transação foi confirmada.

## Jurisdições combinadas e contestação

Cada beneficiário possui uma jurisdição fictícia própria, separada da jurisdição da estrutura. O motor combina as regras aplicáveis de forma explícita: exige a união dos documentos, adota o maior quórum de testemunhas, exige parecer humano se qualquer jurisdição o pedir e aplica o menor prazo de contestação. A jurisdição da estrutura continua determinando somente as taxas ilustrativas de portabilidade e resgate. Essas regras são cenários didáticos, não aconselhamento ou interpretação legal.

O prazo de contestação começa na comunicação do evento e é validado no servidor. Uma tentativa fora da janela é recusada e auditada. A contestação dentro do prazo bloqueia a execução até decisão fundamentada de analista: rejeitar a contestação restaura o estado anterior; acolhê-la mantém o caso bloqueado. Ambas as decisões ficam na trilha de auditoria.

## Conferir o registro em Sepolia

O servidor envia as transações ao contrato EVM e só apresenta o recibo após confirmação. O contrato registra o hash, um identificador sintético de caso, a versão da regra, o destino e o endereço que enviou a transação. Não recebe o arquivo nem dados pessoais.

| Evidência pública | Consulta |
| --- | --- |
| Rede | Ethereum Sepolia (testnet EVM) |
| Contrato | [Abrir no Etherscan](https://sepolia.etherscan.io/address/0xd3fd43cca4f221d55c05e90fbe96d596ba687348) |
| Transação de teste | [Abrir no Etherscan](https://sepolia.etherscan.io/tx/0x4c1191c372550e0f6ba84c88a43d4e801f0f2f467fcbb2068914889132399c65) |

A transação de referência ancora um valor sintético de 128 caracteres `b`; não representa documento de uma família. Novos recibos produzidos na demonstração têm seus próprios links de explorador. O verificador consulta o recibo e o evento correspondente ao hash no contrato. Um resultado negativo no índice da demonstração não prova que um valor jamais tenha sido registrado em qualquer ponto da rede.

## Executar localmente

Requer Node.js 20.9 ou superior. Sem configuração EVM, o projeto pode ser explorado localmente, mas não deve ser descrito como uma ancoragem real.

```bash
npm install
npm test
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000). Para permitir transações reais, copie `.env.example` para `.env.local` e configure um RPC Sepolia, o endereço do contrato e uma chave de carteira de testnet com saldo para gas. A chave é usada apenas no servidor; nunca use uma carteira ou fundos de produção.

```bash
npm run build
npm start
```

## Como os bits viram uma prova verificável

Na etapa **“O que, exatamente, fica provado?”**, a demonstração separa quatro operações:

1. O navegador lê os bytes do arquivo e calcula SHA3-512. O arquivo não é enviado; na conferência posterior, o mesmo cálculo é repetido localmente.
2. Ao concluir o fluxo, o servidor monta um manifesto versionado com regras aplicáveis e versões, referências fictícias, hashes e recibos das evidências, confirmações, parecer, contestação, trilha de auditoria e cálculo simulado.
3. Os campos do manifesto são ordenados de modo determinístico (JSON canônico). Um salt aleatório de 256 bits é combinado ao manifesto para produzir SHA3-512; o salt e o manifesto acompanham o pacote JSON baixável, não a chamada on-chain.
4. A aplicação ancora o compromisso no contrato Sepolia. O verificador recalcula o compromisso a partir do pacote e consulta o recibo e o evento daquela transação específica, incluindo caso sintético e versão da regra.

O pacote permite detectar se seus bytes, contexto ou salt mudaram em relação ao compromisso ancorado. Ele não prova autoria, identidade, veracidade, origem ou validade jurídica do documento. O endereço que envia a transação é uma carteira de serviço da demonstração; não é uma assinatura da pessoa que selecionou o arquivo. O horário informado vem do bloco da rede, não de uma autoridade de carimbo do tempo. O contrato registra hashes e metadados sintéticos, não executa a partilha nem transfere ativos. Não use documentos ou dados pessoais reais.

## Arquitetura e validação

Next.js 16, React 19, TypeScript, Tailwind, Vitest, Solidity e viem. O estado de cada sessão fica separado; em produção, sessões e recibos dependem do armazenamento privado Vercel Blob. A execução local usa arquivos em `.demo-data`, ignorados pelo Git. O contrato Solidity está em [`contracts/HashAnchor.sol`](contracts/HashAnchor.sol); integração e persistência estão em `src/lib/evm.ts` e `src/lib/persistence.ts`.

Os testes automatizados verificam distribuição, versionamento, segregação de funções, regra B.3, execução única e privacidade do verificador. São verificações de lógica; não substituem a confirmação independente de transações no explorador. Execute `npm run lint` para conferir tipos.

Também há testes para prazos de contestação, autorização da resolução, retomada do estado anterior, combinação de documentos e revisão humana em beneficiários de outra jurisdição.

## Escopo e limites

- As famílias, jurisdições, testemunhas, eventos e documentos da demonstração são fictícios. Não use informações pessoais reais.
- Portabilidade, resgate, multas e partilha são cálculos ilustrativos; não há transferência de ativos nem liquidação financeira.
- O seletor de papéis é um recurso didático, não autenticação. A aplicação não está pronta para operar patrimônio ou decisões jurídicas reais.
- Registros de blockchain são públicos e persistentes. O contrato não armazena o documento, mas o hash e metadados sintéticos podem ser consultados por terceiros.
- Os exemplos Aurora/A e Boreal/B são regras de laboratório, não descrições de legislação vigente.

## Autoria e materiais

Idealização e autoria: **Vinicius Monteiro**, participante individual identificado na submissão como **Vmont**. A concepção e estrutura inicial do projeto tiveram apoio do Gemini; implementação e revisão assistidas pelo Codex em VS Code. As imagens da Lina foram obtidas na seção de recursos do evento Hacklab Glina, como material opcional disponibilizado para os projetos.

O edital do Hacklab define os direitos e licenças aplicáveis à submissão e à premiação; esta identificação de autoria não os substitui nem altera seus termos. A licença de bibliotecas e recursos de terceiros deve ser conferida conforme o edital. A autoria do código do projeto e o uso de materiais do evento são apresentados separadamente.

Este repositório não concede, por conta própria, uma licença geral de reprodução, distribuição ou uso comercial da solução. A publicação para avaliação e os direitos decorrentes da submissão seguem o edital e seus termos. As licenças e atribuições das dependências estão resumidas em [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Submissão

O repositório e a demonstração pública precisam ser conferidos sem login em janela privada antes do envio. A entrega na plataforma do desafio também exige preencher os campos próprios — resumo, demonstração, repositório, tecnologias, apresentação e declaração de ferramentas de IA — e concluir o envio. Este README não substitui esses campos. A apresentação curta está disponível em [`public/apresentacao.html`](public/apresentacao.html) e também na rota `/apresentacao.html` da demonstração publicada.

<p align="center"><sub>Cartório Digital · Hacklab Glina · Desafio D–6<br />Idealização e autoria: Vinicius Monteiro · Vmont</sub></p>
