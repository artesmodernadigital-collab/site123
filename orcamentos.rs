use common::{falha, is_admin, json_res, nao_autorizado, preco, query_param, sql};
use serde::Deserialize;
use serde_json::json;
use vercel_runtime::{run, Body, Error, Request, RequestPayloadExt, Response, StatusCode};

#[tokio::main]
async fn main() -> Result<(), Error> {
    run(handler).await
}

#[derive(Deserialize)]
struct Novo {
    nome: String,
    telefone: String,
    email: Option<String>,
    servico: String,
    largura: f64,
    altura: f64,
    quantidade: i32,
    acabamento: String,
    instalacao: bool,
}

#[derive(Deserialize)]
struct Muda {
    status: String,
}

const STATUS: [&str; 5] = ["novo", "em_producao", "pronto", "entregue", "cancelado"];

pub async fn handler(req: Request) -> Result<Response<Body>, Error> {
    match req.method().as_str() {
        // O site público só pode criar orçamentos.
        "POST" => criar(req).await,
        "GET" | "PATCH" | "DELETE" if !is_admin(&req) => nao_autorizado(),
        "GET" => listar().await,
        "PATCH" => mudar_status(req).await,
        "DELETE" => apagar(req).await,
        _ => json_res(StatusCode::METHOD_NOT_ALLOWED, json!({ "erro": "Método não permitido" })),
    }
}

fn invalido(msg: &str) -> Result<Response<Body>, Error> {
    json_res(StatusCode::BAD_REQUEST, json!({ "erro": msg }))
}

async fn criar(req: Request) -> Result<Response<Body>, Error> {
    let n: Novo = match req.payload::<Novo>() {
        Ok(Some(n)) => n,
        _ => return invalido("Dados inválidos"),
    };
    let nome = n.nome.trim().to_string();
    let tel = n.telefone.trim().to_string();
    let email: String = n.email.clone().unwrap_or_default().trim().chars().take(80).collect();
    if nome.is_empty() || nome.chars().count() > 80 || tel.len() < 8 || tel.len() > 25 {
        return invalido("Informe nome e telefone válidos");
    }
    if !(0.1..=50.0).contains(&n.largura)
        || !(0.1..=50.0).contains(&n.altura)
        || !(1..=10000).contains(&n.quantidade)
    {
        return invalido("Medidas ou quantidade fora do limite");
    }
    let total = match preco(&n.servico, n.largura, n.altura, n.quantidade, &n.acabamento, n.instalacao) {
        Some(t) => t,
        None => return invalido("Serviço ou acabamento inválido"),
    };

    // Cria o cliente se ainda não existir e grava o orçamento, tudo numa consulta.
    let q = "WITH c AS (
               INSERT INTO clientes (nome, telefone, email)
               SELECT $1::text, $2::text, $3::text
               WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE lower(nome) = lower($1::text) AND telefone = $2::text)
               RETURNING id)
             INSERT INTO orcamentos (cliente_nome, telefone, email, servico, largura, altura, quantidade, acabamento, instalacao, total)
             VALUES ($1::text, $2::text, $3::text, $4::text, $5::numeric, $6::numeric, $7::int, $8::text, $9::boolean, $10::numeric)
             RETURNING id";
    let params = vec![
        json!(nome),
        json!(tel),
        json!(email),
        json!(n.servico),
        json!(n.largura.to_string()),
        json!(n.altura.to_string()),
        json!(n.quantidade.to_string()),
        json!(n.acabamento),
        json!(n.instalacao.to_string()),
        json!(total.to_string()),
    ];
    match sql(q, params).await {
        Ok(rows) => json_res(
            StatusCode::CREATED,
            json!({ "id": rows.get(0).map(|r| r["id"].clone()), "total": total }),
        ),
        Err(e) => falha(e),
    }
}

async fn listar() -> Result<Response<Body>, Error> {
    let q = "SELECT id, cliente_nome, telefone, email, servico, largura::float8 AS largura, altura::float8 AS altura,
                    quantidade, acabamento, instalacao, total::float8 AS total, status, criado_em::text AS criado_em
             FROM orcamentos ORDER BY id DESC LIMIT 500";
    match sql(q, vec![]).await {
        Ok(rows) => json_res(StatusCode::OK, json!(rows)),
        Err(e) => falha(e),
    }
}

async fn mudar_status(req: Request) -> Result<Response<Body>, Error> {
    let id = match query_param(&req, "id").and_then(|v| v.parse::<i32>().ok()) {
        Some(i) => i,
        None => return invalido("Informe o id"),
    };
    let m: Muda = match req.payload::<Muda>() {
        Ok(Some(m)) if STATUS.contains(&m.status.as_str()) => m,
        _ => return invalido("Status inválido"),
    };
    match sql(
        "UPDATE orcamentos SET status = $1::text WHERE id = $2::int",
        vec![json!(m.status), json!(id.to_string())],
    )
    .await
    {
        Ok(_) => json_res(StatusCode::OK, json!({ "ok": true })),
        Err(e) => falha(e),
    }
}

async fn apagar(req: Request) -> Result<Response<Body>, Error> {
    let id = match query_param(&req, "id").and_then(|v| v.parse::<i32>().ok()) {
        Some(i) => i,
        None => return invalido("Informe o id"),
    };
    match sql("DELETE FROM orcamentos WHERE id = $1::int", vec![json!(id.to_string())]).await {
        Ok(_) => json_res(StatusCode::OK, json!({ "ok": true })),
        Err(e) => falha(e),
    }
}
