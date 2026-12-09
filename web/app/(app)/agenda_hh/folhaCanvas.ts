/** Peças comuns das folhas desenhadas em canvas (Folha de cobertura e Calendário): cores, texto, logos. */
type Ctx = CanvasRenderingContext2D;
export const FONTE = "Arial, Helvetica, sans-serif";
export const COR = { titulo: "#111311", texto: "#2A2D2F", apoio: "#45494B", fraco: "#6D6E71", borda: "#E2E7E3", faixa: "#F1F4F2",
  verde: "#009C48", aviso: "#9A4705", avisoFundo: "#FDEBDD", reprog: "#7A5600", avatar: "#007A38", avatarTexto: "#FFFFFF" };

/** Quebra o texto em linhas que cabem na largura (palavra longa é quebrada por caractere). */
export function quebrarTexto(ctx: Ctx, valor: string, largura: number): string[] {
  const linhas: string[] = [];
  for (const paragrafo of String(valor || "—").split(/\r?\n/)) {
    let linha = "";
    for (const palavra of paragrafo.trim().split(/\s+/).filter(Boolean)) {
      if (ctx.measureText(palavra).width > largura) {
        if (linha) { linhas.push(linha); linha = ""; }
        let parte = "";
        for (const c of palavra) {
          if (parte && ctx.measureText(parte + c).width > largura) { linhas.push(parte); parte = ""; }
          parte += c;
        }
        linha = parte;
      } else if (!linha || ctx.measureText(`${linha} ${palavra}`).width <= largura) {
        linha = linha ? `${linha} ${palavra}` : palavra;
      } else {
        linhas.push(linha);
        linha = palavra;
      }
    }
    linhas.push(linha || " ");
  }
  return linhas;
}

export function escrever(ctx: Ctx, linhas: string[], x: number, y: number, altura: number, cor: string, fonte: string) {
  ctx.fillStyle = cor;
  ctx.font = fonte;
  linhas.forEach((l, i) => ctx.fillText(l, x, y + i * altura));
}

export function carregarImagem(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });
}

/** Logo SVG sem width/height não tem tamanho próprio em todo navegador: recebe as medidas do viewBox antes de virar imagem. */
export async function carregarSvg(src: string): Promise<HTMLImageElement | null> {
  try {
    const texto = await (await fetch(src)).text();
    const vb = /viewBox="[\d.\s-]*?\s([\d.]+)\s([\d.]+)"/.exec(texto);
    const comMedida = vb && !/<svg[^>]*\swidth=/.test(texto) ? texto.replace("<svg", `<svg width="${vb[1]}" height="${vb[2]}"`) : texto;
    const url = URL.createObjectURL(new Blob([comMedida], { type: "image/svg+xml" }));
    const img = await carregarImagem(url);
    URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
}

export function desenharLogo(ctx: Ctx, img: HTMLImageElement | null, x: number, y: number, w: number, h: number) {
  if (!img || !img.width || !img.height) return;
  const e = Math.min(w / img.width, h / img.height);
  ctx.drawImage(img, x + (w - img.width * e) / 2, y + (h - img.height * e) / 2, img.width * e, img.height * e);
}

/** Faixa de cores da marca no topo da folha + as duas logos. */
export async function cabecalhoDaMarca(ctx: Ctx, L: number) {
  const faixa = ["#E41824", "#F07818", "#FCB40C", "#A8C024", "#009C48", "#009CD8", "#006CB4"];
  faixa.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect((L / faixa.length) * i, 0, L / faixa.length + 1, 9); });
  const [alpargatas, sim] = await Promise.all([carregarImagem("/logo_alpargatas.png"), carregarSvg("/logo_sim.svg")]);
  desenharLogo(ctx, alpargatas, 48, 30, 95, 52);
  ctx.fillStyle = COR.borda;
  ctx.fillRect(156, 34, 1, 44);
  desenharLogo(ctx, sim, 170, 26, 110, 60);
}

/** Baixa o arquivo gerado no navegador. */
export function baixarArquivo(nome: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
