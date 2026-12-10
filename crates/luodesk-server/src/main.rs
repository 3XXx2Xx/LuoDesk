use clap::Parser;
use luodesk_server::{ServerConfig, start_server};
#[derive(Parser)]
#[command(name = "luodesk-server", version)]
struct Args {
    #[arg(long, default_value = "0.0.0.0")]
    bind: String,
    #[arg(long, default_value_t = 17890)]
    port: u16,
    #[arg(long)]
    static_dir: Option<std::path::PathBuf>,
    #[arg(long, default_value = "luodesk.sqlite3")]
    db_path: String,
    #[arg(long)]
    no_adapters: bool,
}
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args = Args::parse();
    let server = start_server(ServerConfig {
        bind: args.bind,
        port: args.port,
        static_dir: args.static_dir,
        db_path: args.db_path,
        no_adapters: args.no_adapters,
    })
    .await?;
    println!("LuoDesk listening on {}", server.address);
    tokio::signal::ctrl_c().await?;
    server.shutdown().await?;
    Ok(())
}
