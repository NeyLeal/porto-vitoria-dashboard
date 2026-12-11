import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { MontadorDeEventos, resumoDoEvento } from "./eventos-tail.ts";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER = join(RAIZ, "node_modules", "wrangler", "bin", "wrangler.js");

function principal(): void {
  const montador = new MontadorDeEventos();
  const filho = spawn(process.execPath, [WRANGLER, "tail", "--format", "json"], {
    cwd: RAIZ,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const linhas = createInterface({ input: filho.stdout });
  console.log("aguardando execucoes agendadas, uma por minuto; Ctrl+C encerra");
  linhas.on("line", (linha) => {
    const amostra = montador.receber(linha);
    if (amostra !== null) {
      console.log(resumoDoEvento(amostra));
    }
  });
  process.on("SIGINT", () => {
    filho.kill();
  });
}

principal();
