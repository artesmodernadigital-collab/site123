use common::{falha, is_admin, json_res, nao_autorizado, query_param, sql};
use serde::Deserialize;
use serde_json::{json, Value};
use vercel_runtime::{run, Body, Error, Request, RequestPayloadExt, Response, StatusCode};

#[tokio::main]
async fn main() -> Result<(), Error> {
    run(handler).await
}

#[derive(Deserialize)]
struct Novo {
    nome: String,
    categoria: Option<String>,
    cliente: Option<String>,
    mime: Option<String>,
    tamanho: i32,
    dados: String,
}

fn resp(r: Result<Vec<Value>, String>) -> Result<Response<Body>, Error> {
    match r {
        Ok(v) => json_res(StatusCode::OK, json!(v)),
        Err(e) => falha(e),
    }
}

fn corta(s: Option<String>, n: usize) -> String {
    s.unwrap_or_default().trim().chars().take(n).collect()
}

pub async fn handler(req: Request) -> Result<Response<Body>, Error> {
    if !is_admin(&req) {
        return nao_autorizado();
    }
    let id = query_param(&req, "id").and_then(|v| v.parse::<i32>().ok());
    match (req.method().as_str(), id) {
        ("GET", Some(i)) => resp(sql("SELECT nome, mime, dados FROM documentos WHERE id = $1::int", vec![json!(i.to_string())]).await),
        ("GET", None) => resp(
            sql(
                "SELECT id, nome, categoria, cliente, mime, tamanho, criado_em::text AS criado_em
                 FROM documentos ORDER BY id DESC LIMIT 300",
                vec![],
            )
            .await,
        ),
        ("DELETE", Some(i)) => resp(sql("DELETE FROM documentos WHERE id = $1::int", vec![json!(i.to_string())]).await),
        ("POST", _) => criar(req).await,
        _ => json_res(StatusCode::METHOD_NOT_ALLOWED, json!({ "erro": "Método não permitido" })),
    }
}

async fn criar(req: Request) -> Result<Response<Body>, Error> {
    let n: Novo = match req.payload::<Novo>() {
        Ok(Some(n))
            if !n.nome.trim().is_empty()
                && n.nome.chars().count() <= 200
                && n.dados.starts_with("data:")
                && n.dados.len() <= 3_500_000 =>
        {
            n
        }
        _ => return json_res(StatusCode::BAD_REQUEST, json!({ "erro": "Arquivo inválido ou acima de 2,5 MB" })),
    };
    let q = "INSERT INTO documentos (nome, categoria, cliente, mime, tamanho, dados)
             VALUES ($1::text, $2::text, $3::text, $4::text, $5::int, $6::text) RETURNING id";
    let params = vec![
        json!(n.nome.trim()),
        json!(corta(n.categoria, 40)),
        json!(corta(n.cliente, 80)),
        json!(corta(n.mime, 100)),
        json!(n.tamanho.to_string()),
        json!(n.dados),
    ];
    match sql(q, params).await {
        Ok(rows) => json_res(StatusCode::CREATED, json!({ "id": rows.get(0).map(|r| r["id"].clone()) })),
        Err(e) => falha(e),
    }
}
