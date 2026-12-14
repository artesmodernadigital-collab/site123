use serde_json::{json, Value};
use subtle::ConstantTimeEq;
use vercel_runtime::{Body, Error, Request, Response, StatusCode};

/// Tabela de preços por m² (igual à do site).
const SERVICOS: [(&str, f64); 6] = [
    ("Banner em lona", 45.0),
    ("Adesivo vinil", 60.0),
    ("Fachada em ACM", 280.0),
    ("Lona backlight", 120.0),
    ("Envelopamento", 90.0),
    ("Placa em PVC", 150.0),
];

/// Calcula o total no servidor, para o cliente não conseguir alterar o preço.
pub fn preco(servico: &str, larg: f64, alt: f64, qtd: i32, acab: &str, instalacao: bool) -> Option<f64> {
    let m2 = SERVICOS.iter().find(|s| s.0 == servico)?.1;
    let fator = match acab {
        "padrao" => 1.0,
        "laminado" => 1.15,
        "urgente" => 1.3,
        _ => return None,
    };
    let total = larg * alt * qtd as f64 * m2 * fator + if instalacao { 120.0 } else { 0.0 };
    Some((total * 100.0).round() / 100.0)
}

pub fn json_res(status: StatusCode, v: Value) -> Result<Response<Body>, Error> {
    Ok(Response::builder()
        .status(status)
        .header("Content-Type", "application/json")
        .header("Cache-Control", "no-store")
        .body(v.to_string().into())?)
}

pub fn falha(e: String) -> Result<Response<Body>, Error> {
    eprintln!("erro no banco: {e}");
    json_res(StatusCode::INTERNAL_SERVER_ERROR, json!({ "erro": "Erro no servidor" }))
}

pub fn nao_autorizado() -> Result<Response<Body>, Error> {
    json_res(StatusCode::UNAUTHORIZED, json!({ "erro": "Acesso negado" }))
}

/// Confere a senha do painel (variável ADMIN_PASSWORD) enviada como "Authorization: Bearer ...".
pub fn is_admin(req: &Request) -> bool {
    let senha = std::env::var("ADMIN_PASSWORD").unwrap_or_default();
    if senha.is_empty() {
        return false;
    }
    let enviada = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or("");
    bool::from(enviada.as_bytes().ct_eq(senha.as_bytes()))
}

pub fn query_param(req: &Request, key: &str) -> Option<String> {
    req.uri().query()?.split('&').find_map(|p| {
        let (k, v) = p.split_once('=')?;
        (k == key).then(|| v.to_string())
    })
}

/// Executa SQL no Neon pela API HTTP (não precisa de driver Postgres).
/// Todos os parâmetros vão como texto; use casts no SQL ($1::int, $2::numeric...).
pub async fn sql(query: &str, params: Vec<Value>) -> Result<Vec<Value>, String> {
    let url = std::env::var("DATABASE_URL").map_err(|_| "DATABASE_URL ausente")?;
    let host = url
        .split('@')
        .last()
        .and_then(|s| s.split(|c| c == '/' || c == '?').next())
        .ok_or("DATABASE_URL inválida")?;
    let res = reqwest::Client::new()
        .post(format!("https://{host}/sql"))
        .header("Neon-Connection-String", &url)
        .json(&json!({ "query": query, "params": params }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let ok = res.status().is_success();
    let corpo: Value = res.json().await.map_err(|e| e.to_string())?;
    if !ok {
        return Err(corpo["message"].as_str().unwrap_or("falha na consulta").to_string());
    }
    Ok(corpo["rows"].as_array().cloned().unwrap_or_default())
}
