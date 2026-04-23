# ImobiBot — Agent com Tool Use para Imobiliária

Agent autônomo em TypeScript que decompõe perguntas de corretores em múltiplos passos e executa sozinho. Recebe "apartamento 2 quartos até 400k pet friendly" e entrega um relatório pronto em menos de 30 segundos, tendo decidido sozinho quais ferramentas chamar e em que ordem.

## Como funciona

Agent loop com padrão ReAct (Reasoning + Acting): o LLM recebe uma pergunta e uma lista de tools disponíveis, decide qual chamar, observa o resultado, decide a próxima ação, até ter tudo que precisa pra responder. O loop é controlado pelo código, não pelo LLM — o código mantém o tracking de custo, detecta loops improdutivos e garante que o agent não gasta mais do que o permitido.

Diferente do projeto anterior (GarçomIA, um MCP server reativo), aqui o agent é proativo: você dispara uma vez e ele resolve sozinho. Essa autonomia cria um risco novo — consumo descontrolado de tokens —, por isso o projeto foca tanto em guardrails quanto em funcionalidade.

## Tools expostas

| Tool                 | O que faz                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `search_imoveis`     | Busca imóveis com filtros estruturados (tipo, operação, quartos, preço, bairro, pet friendly) |
| `calcular_custo_m2`  | Calcula custo por m² e compara com média do bairro                                            |
| `buscar_bairro_info` | Retorna informações do bairro (segurança, comércio, transporte)                               |
| `comparar_imoveis`   | Tabela comparativa de até 5 imóveis                                                           |
| `gerar_relatorio`    | Relatório markdown final pra apresentar ao cliente                                            |

## Guardrails

Quatro camadas de proteção contra execução descontrolada:

- **Max iterations (8):** aborta após 8 rodadas sem resolver
- **Timeout (90s):** aborta se ultrapassar 90 segundos
- **Budget cap ($0.50):** aborta se o custo acumulado passar do limite
- **Loop detection:** se a mesma tool é chamada 3 vezes com os mesmos parâmetros, aborta
- **Retry com exponential backoff:** trata erros 429 e 503 do Gemini com espera crescente

Sem isso, um agent pode entrar em loop e queimar o orçamento mensal de API numa tarde.

## Exemplo real

Query: "apartamento 2 quartos até 400k pet friendly"

```
=== Iteração 1 ===
Tokens: 505 in + 57 out | Custo: $0.000055
Chamando tool: search_imoveis(tipo=apartamento, quartos_min=2, preco_max=400000, pet_friendly=true, operacao=venda)

=== Iteração 2 ===
Tokens: 861 in + 98 out | Custo: $0.000094
Chamando tool: gerar_relatorio(lista_ids=[128,111,133], observacoes="Os imóveis listados possuem 4 quartos, atendendo ao critério de '2 quartos ou mais'. Caso a preferência seja estritamente por 2 quartos, por favor, me informe para uma nova busca.")

=== Iteração 3 ===
Tokens: 1238 in + 371 out | Custo: $0.000204
Agent finalizou com resposta.

Duração: 24.64s
Custo total: $0.000353
```

Repara no detalhe: o agent notou sozinho que os imóveis tinham 4 quartos ao invés de 2, e incluiu isso nas observações do relatório. Ninguém programou essa lógica de ambiguidade — o LLM inferiu que "2 quartos" poderia ser interpretado como "exatamente 2" ou "2 ou mais" e optou por comunicar a ambiguidade ao invés de assumir.

## Stack

- TypeScript
- @google/genai (Gemini 2.5 Flash)
- better-sqlite3 (dados fictícios)
- Agent loop manual (sem framework de agents)

## Setup

```bash
npm install
npx ts-node src/setup-db.ts
```

Cria `.env` com sua key do Gemini:

```
GEMINI_API_KEY=sua-chave
```

Roda:

```bash
node --loader ts-node/esm src/index.ts "sua pergunta aqui"
```

## O que aprendi construindo isso

Agent não é mágico — é loop de código em volta de um LLM. A diferença em relação a MCP: no MCP, o LLM client decide quando chamar uma tool (reativo). No agent, o código dispara o loop e o LLM decide todos os passos (proativo). Essa autonomia vem com responsabilidade: você precisa limitar quanto o agent pode gastar, quanto tempo pode rodar, e quantas vezes pode tentar. Sem isso, um bug no prompt vira conta salgada de API.

A descrição das tools no system prompt é o que mais impacta qualidade. Regras do tipo "chame search_imoveis UMA VEZ só" e "termine com gerar_relatorio e responda IMEDIATAMENTE" reduziram o número médio de iterações pela metade. Prompt engineering em agents não é sobre estilo — é sobre eficiência de tokens.

O comportamento emergente impressiona. O agent usou `buscar_bairro_info` quando a pergunta mencionou segurança, sem nenhuma regra explícita forçando isso. Ele infere contexto e seleciona tools apropriadas. É o que diferencia agent de script.

Na próxima fase: adicionar memória entre sessões, permitir chamadas paralelas de tools, e explorar frameworks como LangChain pra comparar com a implementação manual.

---

Parte da minha trilha de estudos em IA aplicada.
