Clientes
 · RS
use common::{falha, is_admin, json_res, nao_autorizado, query_param, sql};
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
    telefone: Option<String>,
    email: Option<String>,
    documento: Option<String>,
    endereco: Option<String>,
}
 
pub async fn handler(req: Request) -> Result<Response<Body>, Error> {
    if !is_admin(&req) {
        return nao_autorizado();
    }
    match req.method().as_str() {
        "GET" => listar().await,
        "POST" => criar(req).await,
        "DELETE" => apagar(req).await,
        _ => json_res(StatusCode::METHOD_NOT_ALLOWED, json!({ "erro": "Método não permitido" })),
    }
}
 
fn invalido(msg: &str) -> Result<Response<Body>, Error> {
    json_res(StatusCode::BAD_REQUEST, json!({ "erro": msg }))
}
 
fn corta(s: Option<String>, n: usize) -> String {
    s.unwrap_or_default().trim().chars().take(n).collect()
}
 
async fn listar() -> Result<Response<Body>, Error> {
    let q = "SELECT id, nome, telefone, email, documento, endereco, criado_em::text AS criado_em FROM clientes ORDER BY id DESC LIMIT 1000";
    match sql(q, vec![]).await {
        Ok(rows) => json_res(StatusCode::OK, json!(rows)),
        Err(e) => falha(e),
    }
}
 
async fn criar(req: Request) -> Result<Response<Body>, Error> {
    let n: Novo = match req.payload::<Novo>() {
        Ok(Some(n)) if !n.nome.trim().is_empty() && n.nome.chars().count() <= 80 => n,
        _ => return invalido("Informe o nome do cliente"),
    };
    let q = "INSERT INTO clientes (nome, telefone, email, documento, endereco)
             VALUES ($1::text, $2::text, $3::text, $4::text, $5::text) RETURNING id";
    let params = vec![
        json!(n.nome.trim()),
        json!(corta(n.telefone, 25)),
        json!(corta(n.email, 80)),
        json!(corta(n.documento, 20)),
        json!(corta(n.endereco, 120)),
    ];
    match sql(q, params).await {
        Ok(rows) => json_res(StatusCode::CREATED, json!({ "id": rows.get(0).map(|r| r["id"].clone()) })),
        Err(e) => falha(e),
    }
}
 
async fn apagar(req: Request) -> Result<Response<Body>, Error> {
    let id = match query_param(&req, "id").and_then(|v| v.parse::<i32>().ok()) {
        Some(i) => i,
        None => return invalido("Informe o id"),
    };
    match sql("DELETE FROM clientes WHERE id = $1::int", vec![json!(id.to_string())]).await {
        Ok(_) => json_res(StatusCode::OK, json!({ "ok": true })),
        Err(e) => falha(e),
    }
}
 
