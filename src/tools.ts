import Database from "better-sqlite3";

const db = new Database("imobibot.db");

// ===== Tipos compartilhados =====

export interface FiltrosBusca {
  tipo?: "apartamento" | "casa";
  operacao?: "venda" | "aluguel";
  quartos_min?: number;
  preco_max?: number;
  bairro?: string;
  pet_friendly?: boolean;
}

// ===== Tools =====

export function searchImoveis(filtros: FiltrosBusca) {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (filtros.tipo) {
    where.push("tipo = ?");
    params.push(filtros.tipo);
  }
  if (filtros.operacao) {
    where.push("operacao = ?");
    params.push(filtros.operacao);
  }
  if (filtros.quartos_min) {
    where.push("quartos >= ?");
    params.push(filtros.quartos_min);
  }
  if (filtros.preco_max) {
    where.push("preco <= ?");
    params.push(filtros.preco_max);
  }
  if (filtros.bairro) {
    where.push("LOWER(bairro) = LOWER(?)");
    params.push(filtros.bairro);
  }
  if (filtros.pet_friendly) {
    where.push("pet_friendly = 1");
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const stmt = db.prepare(`
    SELECT id, tipo, operacao, bairro, quartos, banheiros, vagas, area_m2, preco, pet_friendly, mobiliado, endereco
    FROM imoveis
    ${whereClause}
    ORDER BY preco ASC
    LIMIT 20
  `);

  const resultados = stmt.all(...params);

  return {
    total_encontrado: resultados.length,
    imoveis: resultados,
  };
}

export function calcularCustoM2(imovelId: number) {
  const imovel = db
    .prepare(
      "SELECT id, tipo, bairro, preco, area_m2, operacao FROM imoveis WHERE id = ?",
    )
    .get(imovelId) as
    | {
        id: number;
        tipo: string;
        bairro: string;
        preco: number;
        area_m2: number;
        operacao: string;
      }
    | undefined;

  if (!imovel) {
    return { erro: `Imóvel ${imovelId} não encontrado.` };
  }

  const custoM2 = imovel.preco / imovel.area_m2;

  const media = db
    .prepare(
      "SELECT AVG(preco / area_m2) as media FROM imoveis WHERE bairro = ? AND operacao = ? AND tipo = ?",
    )
    .get(imovel.bairro, imovel.operacao, imovel.tipo) as { media: number };

  const posicao = custoM2 < media.media ? "abaixo_da_media" : "acima_da_media";
  const diferencaPct = ((custoM2 - media.media) / media.media) * 100;

  return {
    imovel_id: imovel.id,
    preco: imovel.preco,
    area_m2: imovel.area_m2,
    custo_por_m2: Math.round(custoM2),
    media_bairro_m2: Math.round(media.media),
    posicao_vs_media: posicao,
    diferenca_percentual: Math.round(diferencaPct * 10) / 10,
  };
}

export function buscarBairroInfo(bairro: string) {
  const info = db
    .prepare(
      "SELECT nome, distancia_centro_km, nivel_seguranca, comercio_proximo, transporte_publico FROM bairros WHERE LOWER(nome) = LOWER(?)",
    )
    .get(bairro);

  if (!info) {
    return { erro: `Bairro "${bairro}" não encontrado.` };
  }

  const totalImoveis = db
    .prepare("SELECT COUNT(*) as total FROM imoveis WHERE bairro = ?")
    .get(bairro) as { total: number };

  return {
    ...info,
    total_imoveis_disponiveis: totalImoveis.total,
  };
}

export function compararImoveis(listaIds: number[]) {
  if (listaIds.length > 5) {
    return { erro: "Máximo 5 imóveis para comparação." };
  }

  const placeholders = listaIds.map(() => "?").join(",");
  const imoveis = db
    .prepare(
      `SELECT id, tipo, operacao, bairro, quartos, banheiros, vagas, area_m2, preco, pet_friendly, mobiliado, endereco
     FROM imoveis WHERE id IN (${placeholders})`,
    )
    .all(...listaIds);

  return {
    total_comparado: imoveis.length,
    imoveis,
  };
}

export function gerarRelatorio(listaIds: number[], observacoes: string) {
  const placeholders = listaIds.map(() => "?").join(",");
  const imoveis = db
    .prepare(`SELECT * FROM imoveis WHERE id IN (${placeholders})`)
    .all(...listaIds) as Array<{
    id: number;
    tipo: string;
    operacao: string;
    bairro: string;
    quartos: number;
    banheiros: number;
    vagas: number;
    area_m2: number;
    preco: number;
    pet_friendly: number;
    mobiliado: number;
    aceita_financiamento: number;
    endereco: string;
  }>;

  let relatorio = "# Relatório de Imóveis\n\n";
  relatorio += `## Análise do corretor\n\n${observacoes}\n\n`;
  relatorio += `## Imóveis selecionados (${imoveis.length})\n\n`;

  imoveis.forEach((im, idx) => {
    const precoFormatado =
      im.operacao === "venda"
        ? `R$ ${im.preco.toLocaleString("pt-BR")}`
        : `R$ ${im.preco.toLocaleString("pt-BR")}/mês`;

    relatorio += `### Opção ${idx + 1} — ${im.tipo} em ${im.bairro}\n`;
    relatorio += `- **Endereço:** ${im.endereco}\n`;
    relatorio += `- **Operação:** ${im.operacao}\n`;
    relatorio += `- **Preço:** ${precoFormatado}\n`;
    relatorio += `- **Área:** ${im.area_m2}m² | ${im.quartos} quartos | ${im.banheiros} banheiros | ${im.vagas} vagas\n`;
    relatorio += `- **Pet friendly:** ${im.pet_friendly ? "sim" : "não"}\n`;
    if (im.operacao === "aluguel") {
      relatorio += `- **Mobiliado:** ${im.mobiliado ? "sim" : "não"}\n`;
    }
    relatorio += "\n";
  });

  return { relatorio_markdown: relatorio };
}
