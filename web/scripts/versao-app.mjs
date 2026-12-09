// Grava public/app/versao.json com a versão deste build (o commit na Vercel). O app/site aberto compara com a versão que
// carregou e se atualiza sozinho quando há deploy novo (components/AppInstalavel.tsx). Gerado no build, fora do git.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const versao = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || `local-${Date.now()}`;
mkdirSync(join(raiz, "public", "app"), { recursive: true });
writeFileSync(join(raiz, "public", "app", "versao.json"), JSON.stringify({ versao }));
