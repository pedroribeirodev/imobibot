import { chamarLLM, formatarCusto } from "./llm.js";
import {
  buscarBairroInfo,
  calcularCustoM2,
  compararImoveis,
  FiltrosBusca,
  gerarRelatorio,
  searchImoveis,
} from "./tools.js";

const MAX_ITERATIONS = 8;
const TIMEOUT_MS = 90_000;
const MAX_BUDGET_USD = 0.5;

const TOOLS_DESCRIPTION = `
Você tem acesso a estas tools. Responda SEMPRE em JSON válido com um destes formatos:

Pra chamar uma tool:
{"tool": "nome_da_tool", "params": { ... }}

Pra resposta final ao usuário:
{"final_answer": "texto da resposta em markdown"}

Tools disponíveis:

1. search_imoveis
   Busca imóveis no banco com filtros.
   Params: { tipo?: "apartamento"|"casa", operacao?: "venda"|"aluguel", quartos_min?: number, preco_max?: number, bairro?: string, pet_friendly?: boolean }

2. calcular_custo_m2
   Calcula custo por m² de um imóvel e compara com média do bairro.
   Params: { imovel_id: number }

3. buscar_bairro_info
   Retorna informações de um bairro (segurança, comércio, transporte).
   Params: { bairro: string }

4. comparar_imoveis
   Compara até 5 imóveis lado a lado.
   Params: { lista_ids: number[] }

5. gerar_relatorio
   Gera relatório markdown final pra apresentar ao cliente.
   Params: { lista_ids: number[], observacoes: string }

Regras:
- Chame search_imoveis UMA VEZ só. Se os resultados não servem, ajuste filtros e chame de novo, mas nunca repita a mesma busca
- Após search_imoveis, escolha no máximo 3 candidatos promissores
- Use calcular_custo_m2 apenas uma vez pra comparar o custo/m² geral — mas se possível, pule essa tool
- Termine com gerar_relatorio e responda com final_answer IMEDIATAMENTE após receber o relatório
- Seja direto. Menos tools chamadas = resposta mais rápida pro cliente
- Se nenhum imóvel match, responda direto com final_answer sugerindo relaxar critérios — sem gerar_relatorio
`;

interface HistoricoItem {
  tool: string;
  params: Record<string, unknown>;
  resultado: unknown;
}

interface AgentResult {
  resposta: string;
  iteracoes: number;
  custo_total_usd: number;
  tokens_input: number;
  tokens_output: number;
  motivo_parada:
    | "sucesso"
    | "max_iterations"
    | "timeout"
    | "budget"
    | "loop_detectado";
  historico: HistoricoItem[];
}

function executarTool(tool: string, params: Record<string, unknown>): unknown {
  switch (tool) {
    case "search_imoveis":
      return searchImoveis(params as FiltrosBusca);
    case "calcular_custo_m2":
      return calcularCustoM2(params.imovel_id as number);
    case "buscar_bairro_info":
      return buscarBairroInfo(params.bairro as string);
    case "comparar_imoveis":
      return compararImoveis(params.lista_ids as number[]);
    case "gerar_relatorio":
      return gerarRelatorio(
        params.lista_ids as number[],
        params.observacoes as string,
      );
    default:
      return { erro: `Tool "${tool}" não existe.` };
  }
}

function detectarLoop(historico: HistoricoItem[]): boolean {
  if (historico.length < 3) return false;
  const ultimos3 = historico.slice(-3);
  const primeiro = JSON.stringify({
    t: ultimos3[0]!.tool,
    p: ultimos3[0]!.params,
  });
  return ultimos3.every(
    (h) => JSON.stringify({ t: h.tool, p: h.params }) === primeiro,
  );
}

function extrairJSON(texto: string): Record<string, unknown> | null {
  const limpo = texto.replace(/```json\s*|\s*```/g, "").trim();
  try {
    return JSON.parse(limpo);
  } catch {
    const match = limpo.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function executarAgent(pergunta: string): Promise<AgentResult> {
  const inicio = Date.now();
  const historico: HistoricoItem[] = [];
  let custoTotal = 0;
  let tokensInput = 0;
  let tokensOutput = 0;

  const systemInstruction = `Você é um agent especializado em imobiliária. Sua função é ajudar corretores a encontrar imóveis pros clientes. ${TOOLS_DESCRIPTION}`;

  for (let i = 1; i <= MAX_ITERATIONS; i++) {
    if (Date.now() - inicio > TIMEOUT_MS) {
      return resultadoParcial(
        historico,
        custoTotal,
        tokensInput,
        tokensOutput,
        i,
        "timeout",
      );
    }
    if (custoTotal >= MAX_BUDGET_USD) {
      return resultadoParcial(
        historico,
        custoTotal,
        tokensInput,
        tokensOutput,
        i,
        "budget",
      );
    }
    if (detectarLoop(historico)) {
      return resultadoParcial(
        historico,
        custoTotal,
        tokensInput,
        tokensOutput,
        i,
        "loop_detectado",
      );
    }

    const historicoStr =
      historico.length === 0
        ? "Nenhuma tool chamada ainda."
        : historico
            .map(
              (h, idx) =>
                `Step ${idx + 1}: ${h.tool}(${JSON.stringify(h.params)}) → ${JSON.stringify(h.resultado).slice(0, 800)}`,
            )
            .join("\n\n");

    const prompt = `Pergunta do corretor: "${pergunta}"

Histórico de tools chamadas:
${historicoStr}

Próxima ação (responda APENAS JSON):`;

    console.log(`\n=== Iteração ${i} ===`);
    const resposta = await chamarLLM(prompt, systemInstruction);
    custoTotal += resposta.usage.custo_usd;
    tokensInput += resposta.usage.input_tokens;
    tokensOutput += resposta.usage.output_tokens;

    console.log(
      `Tokens: ${resposta.usage.input_tokens} in + ${resposta.usage.output_tokens} out | Custo: ${formatarCusto(resposta.usage.custo_usd)}`,
    );

    const parsed = extrairJSON(resposta.texto);
    if (!parsed) {
      console.log("LLM retornou formato inválido. Abortando.");
      return resultadoParcial(
        historico,
        custoTotal,
        tokensInput,
        tokensOutput,
        i,
        "loop_detectado",
      );
    }

    if ("final_answer" in parsed) {
      console.log("Agent finalizou com resposta.");
      return {
        resposta: parsed.final_answer as string,
        iteracoes: i,
        custo_total_usd: custoTotal,
        tokens_input: tokensInput,
        tokens_output: tokensOutput,
        motivo_parada: "sucesso",
        historico,
      };
    }

    if ("tool" in parsed && "params" in parsed) {
      const tool = parsed.tool as string;
      const params = parsed.params as Record<string, unknown>;
      console.log(`Chamando tool: ${tool}(${JSON.stringify(params)})`);
      const resultado = executarTool(tool, params);
      historico.push({ tool, params, resultado });
      continue;
    }

    console.log("Resposta do LLM sem 'final_answer' nem 'tool'. Abortando.");
    return resultadoParcial(
      historico,
      custoTotal,
      tokensInput,
      tokensOutput,
      i,
      "loop_detectado",
    );
  }

  return resultadoParcial(
    historico,
    custoTotal,
    tokensInput,
    tokensOutput,
    MAX_ITERATIONS,
    "max_iterations",
  );
}

function resultadoParcial(
  historico: HistoricoItem[],
  custo: number,
  tokensIn: number,
  tokensOut: number,
  iteracoes: number,
  motivo: AgentResult["motivo_parada"],
): AgentResult {
  const mensagens: Record<AgentResult["motivo_parada"], string> = {
    sucesso: "",
    max_iterations: `Atingi o limite de ${MAX_ITERATIONS} iterações sem resolver.`,
    timeout: `Passou do tempo limite de ${TIMEOUT_MS / 1000}s.`,
    budget: `Atingi o limite de custo ($${MAX_BUDGET_USD}).`,
    loop_detectado: "Detectei um loop. Abortando.",
  };

  return {
    resposta: mensagens[motivo],
    iteracoes,
    custo_total_usd: custo,
    tokens_input: tokensIn,
    tokens_output: tokensOut,
    motivo_parada: motivo,
    historico,
  };
}
