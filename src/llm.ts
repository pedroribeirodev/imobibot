import { GoogleGenAI } from "@google/genai";
import "dotenv/config";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

const PRECO_INPUT_POR_MILHAO = 0.075;
const PRECO_OUTPUT_POR_MILHAO = 0.3;

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  custo_usd: number;
}

export interface LLMResponse {
  texto: string;
  usage: TokenUsage;
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function chamarLLM(
  prompt: string,
  systemInstruction?: string,
): Promise<LLMResponse> {
  const MAX_TENTATIVAS = 3;
  let ultimoErro: unknown;

  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: systemInstruction ? { systemInstruction } : undefined,
      });

      const inputTokens = response.usageMetadata?.promptTokenCount ?? 0;
      const outputTokens = response.usageMetadata?.candidatesTokenCount ?? 0;

      const custoInput = (inputTokens / 1_000_000) * PRECO_INPUT_POR_MILHAO;
      const custoOutput = (outputTokens / 1_000_000) * PRECO_OUTPUT_POR_MILHAO;

      return {
        texto: response.text ?? "",
        usage: {
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          custo_usd: custoInput + custoOutput,
        },
      };
    } catch (err: unknown) {
      ultimoErro = err;
      const status = (err as { status?: number }).status;

      // Só tenta de novo se for erro transitório (503, 429)
      if (status !== 503 && status !== 429) throw err;

      if (tentativa < MAX_TENTATIVAS) {
        const espera = 1000 * Math.pow(2, tentativa - 1); // 1s, 2s, 4s
        console.log(
          `  API instável (${status}), tentando de novo em ${espera}ms...`,
        );
        await sleep(espera);
      }
    }
  }

  throw ultimoErro;
}

export function formatarCusto(usd: number): string {
  return `$${usd.toFixed(6)}`;
}
