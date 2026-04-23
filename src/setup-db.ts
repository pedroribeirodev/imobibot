import Database from "better-sqlite3";

const db = new Database("imobibot.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS bairros (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL UNIQUE,
    distancia_centro_km REAL NOT NULL,
    nivel_seguranca TEXT NOT NULL,
    comercio_proximo TEXT NOT NULL,
    transporte_publico TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS imoveis (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL,
    operacao TEXT NOT NULL,
    bairro TEXT NOT NULL,
    quartos INTEGER NOT NULL,
    banheiros INTEGER NOT NULL,
    vagas INTEGER NOT NULL,
    area_m2 REAL NOT NULL,
    preco REAL NOT NULL,
    pet_friendly INTEGER NOT NULL,
    mobiliado INTEGER NOT NULL,
    aceita_financiamento INTEGER NOT NULL,
    endereco TEXT NOT NULL
  );
`);

db.exec("DELETE FROM imoveis; DELETE FROM bairros;");

// 10 bairros fictícios de Bonfim-MG
const bairros = [
  [
    "Centro",
    0.5,
    "medio",
    "comercio forte, supermercados, farmacias",
    "onibus frequente",
  ],
  ["Vila Serrana", 2.1, "alto", "mercadinho, padaria", "onibus escasso"],
  ["Jardim das Flores", 3.5, "alto", "comercio moderado", "onibus regular"],
  ["Morada do Sol", 4.2, "medio", "poucos estabelecimentos", "onibus escasso"],
  ["Residencial Bonfim", 5.8, "alto", "comercio moderado", "onibus regular"],
  ["Vila Nova", 1.8, "medio", "comercio moderado", "onibus frequente"],
  ["Alto do Bonfim", 6.5, "alto", "comercio limitado", "onibus escasso"],
  ["Boa Vista", 3.2, "medio", "comercio moderado", "onibus regular"],
  ["Cidade Nova", 4.8, "medio", "mercadinho, padaria", "onibus regular"],
  ["Vila Esperanca", 2.5, "baixo", "comercio basico", "onibus frequente"],
];

const stmtBairro = db.prepare(
  "INSERT INTO bairros (nome, distancia_centro_km, nivel_seguranca, comercio_proximo, transporte_publico) VALUES (?, ?, ?, ?, ?)",
);
for (const b of bairros) stmtBairro.run(...b);

// Gera 150 imóveis aleatórios mas plausíveis
const nomesRuas = [
  "Rua das Acacias",
  "Av. Brasil",
  "Rua Minas Gerais",
  "Rua Sao Paulo",
  "Av. Bonfim",
  "Rua dos Ipes",
  "Rua Goias",
  "Rua Bahia",
  "Av. Central",
  "Rua Paraiba",
  "Rua Ceara",
  "Rua Espirito Santo",
];

const stmtImovel = db.prepare(`
  INSERT INTO imoveis 
  (tipo, operacao, bairro, quartos, banheiros, vagas, area_m2, preco, pet_friendly, mobiliado, aceita_financiamento, endereco)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

for (let i = 0; i < 150; i++) {
  const tipo = Math.random() < 0.7 ? "apartamento" : "casa";
  const operacao = Math.random() < 0.5 ? "venda" : "aluguel";
  const bairro = bairros[Math.floor(Math.random() * bairros.length)]![0];
  const quartos = Math.floor(Math.random() * 4) + 1; // 1 a 4
  const banheiros = Math.min(quartos, Math.floor(Math.random() * 3) + 1);
  const vagas = Math.floor(Math.random() * 3); // 0 a 2
  const area =
    tipo === "apartamento"
      ? Math.floor(40 + Math.random() * 120) // 40-160 m²
      : Math.floor(80 + Math.random() * 220); // 80-300 m²

  let preco: number;
  if (operacao === "venda") {
    const basePorM2 = tipo === "apartamento" ? 3500 : 2800;
    preco = Math.floor(area * basePorM2 * (0.7 + Math.random() * 0.6));
  } else {
    const basePorM2 = tipo === "apartamento" ? 18 : 15;
    preco = Math.floor(area * basePorM2 * (0.7 + Math.random() * 0.6));
  }

  const petFriendly = Math.random() < 0.6 ? 1 : 0;
  const mobiliado = operacao === "aluguel" && Math.random() < 0.3 ? 1 : 0;
  const aceitaFinanciamento = operacao === "venda" ? 1 : 0;
  const numero = Math.floor(Math.random() * 2000) + 100;
  const endereco = `${nomesRuas[Math.floor(Math.random() * nomesRuas.length)]}, ${numero}`;

  stmtImovel.run(
    tipo,
    operacao,
    bairro,
    quartos,
    banheiros,
    vagas,
    area,
    preco,
    petFriendly,
    mobiliado,
    aceitaFinanciamento,
    endereco,
  );
}

console.log("Banco populado:");
console.log(`${bairros.length} bairros`);
console.log("150 imoveis");

const vendas = db
  .prepare("SELECT COUNT(*) as c FROM imoveis WHERE operacao = 'venda'")
  .get() as { c: number };
const alugueis = db
  .prepare("SELECT COUNT(*) as c FROM imoveis WHERE operacao = 'aluguel'")
  .get() as { c: number };
console.log(`  - ${vendas.c} para venda`);
console.log(`  - ${alugueis.c} para aluguel`);

db.close();
