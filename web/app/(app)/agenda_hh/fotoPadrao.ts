"use client";

import { FOTO_QUALIDADE, LIMITE_FOTO } from "@/lib/agendaHh/regras";

/**
 * Foto do técnico no padrão corporativo, feita por IA no próprio navegador (pedido do usuário, 07/12/2026): a foto não sai do site.
 * - MediaPipe (Google, Apache-2.0): `selfie_segmenter` recorta a pessoa e `blaze_face_short_range` acha o rosto
 *   (modelos em /public/modelos, motor WebAssembly em /public/mediapipe/wasm, copiado no build).
 * - Fundo de estúdio único (cinza-azulado com luz suave), rosto no mesmo tamanho e posição, balanço de branco e luz suaves.
 * - O quadro nunca sai da foto original (sem borda inventada): amplia e desloca o rosto o mínimo necessário.
 * As 12 fotos que já existiam foram tratadas do mesmo jeito (mesmos modelos, script local).
 */
export const LADO_PADRAO = 320;
const ROSTO = 0.42; // altura do rosto / lado
const CENTRO_Y = 0.4; // centro do rosto na vertical

type Modelos = { seg: import("@mediapipe/tasks-vision").ImageSegmenter; face: import("@mediapipe/tasks-vision").FaceDetector };
let modelos: Promise<Modelos> | null = null;

function carregarModelos(): Promise<Modelos> {
  modelos ??= (async () => {
    const { FilesetResolver, ImageSegmenter, FaceDetector } = await import("@mediapipe/tasks-vision");
    const fs = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
    const [seg, face] = await Promise.all([
      ImageSegmenter.createFromOptions(fs, {
        baseOptions: { modelAssetPath: "/modelos/selfie_segmenter.tflite", delegate: "CPU" },
        runningMode: "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false,
      }),
      FaceDetector.createFromOptions(fs, {
        baseOptions: { modelAssetPath: "/modelos/blaze_face_short_range.tflite", delegate: "CPU" },
        runningMode: "IMAGE", minDetectionConfidence: 0.4,
      }),
    ]);
    return { seg, face };
  })();
  modelos.catch(() => { modelos = null; });
  return modelos;
}

function lerImagem(origem: Blob): Promise<HTMLImageElement> {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(origem);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); falha(new Error("Imagem ilegível")); };
    img.src = url;
  });
}

const tela = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });

/** Fundo de estúdio: claro no centro-alto, cinza-azulado nas bordas (o mesmo do script das fotos antigas). */
function pintarFundo(ctx: CanvasRenderingContext2D, n: number) {
  const g = ctx.createRadialGradient(n * 0.5, n * 0.35, 0, n * 0.5, n * 0.35, n * 0.75);
  g.addColorStop(0, "rgb(238,241,244)");
  g.addColorStop(1, "rgb(196,205,214)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
}

/** Balanço de branco (mundo cinza na pessoa, 60% do ganho, limitado) e um leve aumento de contraste. */
function corrigirCor(dados: ImageData) {
  const p = dados.data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 128) { r += p[i]; g += p[i + 1]; b += p[i + 2]; n++; }
  if (n < 100) return;
  const media = (r + g + b) / (3 * n);
  const ganho = [r, g, b].map((c) => 1 + (Math.min(1.15, Math.max(0.85, media / Math.max(1, c / n))) - 1) * 0.6);
  for (let i = 0; i < p.length; i += 4) {
    for (let k = 0; k < 3; k++) p[i + k] = Math.max(0, Math.min(255, (p[i + k] * ganho[k] - 128) * 1.06 + 128));
  }
}

/** Gera a foto padronizada (data URL JPEG, quadrada). Lança erro se a IA não carregar: quem chama usa o recorte simples. */
export async function fotoPadrao(arquivo: Blob): Promise<string> {
  const img = await lerImagem(arquivo);
  // trabalha em até 960 px (fotos de celular são grandes; as pequenas são ampliadas para o recorte ficar liso)
  const f = 960 / Math.max(img.naturalWidth, img.naturalHeight);
  const w = Math.max(1, Math.round(img.naturalWidth * f)), h = Math.max(1, Math.round(img.naturalHeight * f));
  const fonte = tela(w, h);
  const fctx = fonte.getContext("2d")!;
  fctx.imageSmoothingQuality = "high";
  fctx.drawImage(img, 0, 0, w, h);

  const { seg, face } = await carregarModelos();
  const r = seg.segment(fonte);
  let mtela: HTMLCanvasElement;
  try {
    const masc = r.confidenceMasks?.[0];
    if (!masc) throw new Error("Sem recorte");
    const conf = masc.getAsFloat32Array();
    const mw = masc.width, mh = masc.height;
    // máscara suave: 0,25–0,75 vira 0–1 (borda limpa), desenhada como alfa
    mtela = tela(mw, mh);
    const mctx = mtela.getContext("2d")!;
    const md = mctx.createImageData(mw, mh);
    for (let i = 0; i < conf.length; i++) {
      md.data[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, (conf[i] - 0.25) / 0.5)) * 255);
    }
    mctx.putImageData(md, 0, 0);
  } finally {
    r.close();
  }

  const rostos = face.detect(fonte).detections;
  let cx: number, cy: number, fh: number;
  const caixa = rostos.map((d) => d.boundingBox!).filter(Boolean).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (caixa) {
    cx = caixa.originX + caixa.width / 2; cy = caixa.originY + caixa.height / 2; fh = caixa.height * 1.25;
  } else {
    cx = w / 2; cy = h * 0.35; fh = h * 0.3;
  }
  const L = LADO_PADRAO;
  // rosto pequeno numa foto grande: amplia no máximo 3× o lado menor (mais que isso fica borrado)
  const s = Math.max(Math.min((ROSTO * L) / fh, (3 * L) / Math.min(w, h)), L / w, L / h);
  const tx = Math.min(0, Math.max(L - w * s, L / 2 - cx * s));
  const ty = Math.min(0, Math.max(L - h * s, CENTRO_Y * L - cy * s));

  // pessoa recortada, já no enquadramento final
  const pessoa = tela(L, L);
  const pctx = pessoa.getContext("2d")!;
  pctx.imageSmoothingQuality = "high";
  pctx.setTransform(s, 0, 0, s, tx, ty);
  pctx.drawImage(fonte, 0, 0);
  pctx.globalCompositeOperation = "destination-in";
  pctx.filter = "blur(1px)";
  pctx.drawImage(mtela, 0, 0, w, h);
  pctx.setTransform(1, 0, 0, 1, 0, 0);
  pctx.filter = "none";
  pctx.globalCompositeOperation = "source-over";
  const dados = pctx.getImageData(0, 0, L, L);
  corrigirCor(dados);
  pctx.putImageData(dados, 0, 0);

  const saida = tela(L, L);
  const sctx = saida.getContext("2d")!;
  pintarFundo(sctx, L);
  sctx.drawImage(pessoa, 0, 0);
  for (let q = Math.max(FOTO_QUALIDADE, 0.86); q >= 0.6; q -= 0.06) {
    const url = saida.toDataURL("image/jpeg", q);
    if (url.length <= LIMITE_FOTO) return url;
  }
  throw new Error("Foto grande demais");
}
