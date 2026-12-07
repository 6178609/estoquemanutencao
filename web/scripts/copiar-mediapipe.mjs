// Copia o motor WebAssembly do MediaPipe (IA das fotos dos técnicos, Controle de HH) do node_modules para public/, para o
// navegador carregar do próprio site (a CSP só deixa o próprio endereço). Fica fora do git (.gitignore): é gerado no build.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const destino = join(raiz, "public", "mediapipe", "wasm");
mkdirSync(destino, { recursive: true });
cpSync(join(raiz, "node_modules", "@mediapipe", "tasks-vision", "wasm"), destino, { recursive: true });
