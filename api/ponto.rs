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
    funcionario: String,
    tipo: String,
    selfie: String,
}

const TIPOS: [&str; 4] = ["entrada", "saida_almoco", "volta_almoco", "saida"];

fn resp(r: Result<Vec<Value>, String>) -> Result<Response<Body>, Error> {
    match r {
        Ok(v) => json_res(StatusCode::OK, json!(v)),
        Err(e) => falha(e),
    }
}

pub async fn handler(req: Request) -> Result<Response<Body>, Error> {
    if !is_admin(&req) {
        return nao_autorizado();
    }
    let id = query_param(&req, "id").and_then(|v| v.parse::<i32>().ok());
    match (req.method().as_str(), id) {
        ("GET", Some(i)) => resp(sql("SELECT selfie FROM ponto WHERE id = $1::int", vec![json!(i.to_string())]).await),
        ("GET", None) => resp(
            sql(
                "SELECT id, funcionario, tipo, criado_em::text AS criado_em, (coalesce(selfie, '') <> '') AS tem_selfie
                 FROM ponto ORDER BY id DESC LIMIT 200",
                vec![],
            )
            .await,
        ),
        ("POST", _) => criar(req).await,
        _ => json_res(StatusCode::METHOD_NOT_ALLOWED, json!({ "erro": "Método não permitido" })),
    }
}

async fn criar(req: Request) -> Result<Response<Body>, Error> {
    let n: Novo = match req.payload::<Novo>() {
        Ok(Some(n))
            if !n.funcionario.trim().is_empty()
                && n.funcionario.chars().count() <= 60
                && TIPOS.contains(&n.tipo.as_str())
                && n.selfie.starts_with("data:image/jpeg;base64,")
                && n.selfie.len() <= 300_000 =>
        {
            n
        }
        _ => return json_res(StatusCode::BAD_REQUEST, json!({ "erro": "Dados do ponto inválidos" })),
    };
    let q = "INSERT INTO ponto (funcionario, tipo, selfie) VALUES ($1::text, $2::text, $3::text) RETURNING id";
    match sql(q, vec![json!(n.funcionario.trim()), json!(n.tipo), json!(n.selfie)]).await {
        Ok(rows) => json_res(StatusCode::CREATED, json!({ "id": rows.get(0).map(|r| r["id"].clone()) })),
        Err(e) => falha(e),
    }
}
