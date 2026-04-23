import { executarAgent } from "./agent.js";
import { formatarCusto } from "./llm.js";

async function main() {
  const pergunta = process.argv.slice(2).join(" ");

  if (!pergunta) {
    console.log('Uso: npx ts-node src/index.ts "sua pergunta aqui"');
    console.log("\nExemplos:");
    console.log(
      '  npx ts-node src/index.ts "apartamento 2 quartos até 400k pet friendly"',
    );
    console.log(
      '  npx ts-node src/index.ts "casa pra alugar até 2500 com vaga"',
    );
    console.log(
      '  npx ts-node src/index.ts "melhores apartamentos no centro pra venda"',
    );
    process.exit(1);
  }

  console.log(`\nPergunta: "${pergunta}"`);
  console.log("=".repeat(60));

  const inicio = Date.now();
  const resultado = await executarAgent(pergunta);
  const duracao = ((Date.now() - inicio) / 1000).toFixed(2);

  console.log("\n" + "=".repeat(60));
  console.log("RESPOSTA DO AGENT");
  console.log("=".repeat(60));
  console.log(resultado.resposta);

  console.log("\n" + "=".repeat(60));
  console.log("MÉTRICAS DA EXECUÇÃO");
  console.log("=".repeat(60));
  console.log(`Motivo da parada: ${resultado.motivo_parada}`);
  console.log(`Iterações: ${resultado.iteracoes}`);
  console.log(`Duração: ${duracao}s`);
  console.log(
    `Tokens: ${resultado.tokens_input} input + ${resultado.tokens_output} output`,
  );
  console.log(`Custo total: ${formatarCusto(resultado.custo_total_usd)}`);
  console.log(`Tools chamadas: ${resultado.historico.length}`);

  if (resultado.historico.length > 0) {
    console.log("\nSequência de tool calls:");
    resultado.historico.forEach((h, idx) => {
      console.log(
        `  ${idx + 1}. ${h.tool}(${JSON.stringify(h.params).slice(0, 80)})`,
      );
    });
  }
}

main().catch((err) => {
  console.error("Erro:", err);
  process.exit(1);
});
