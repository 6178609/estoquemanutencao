/**
 * PDF A4 em paisagem a partir de um canvas (pedido do usuário, 09/12/2026: o calendário sai na horizontal, sem depender da
 * janela de impressão do celular). A imagem ocupa a largura da página; se for mais alta que uma página, é cortada em várias.
 * PDF mínimo escrito à mão: uma imagem JPEG (DCTDecode) por página, sem dependência.
 */
const A4_PAISAGEM = { w: 841.89, h: 595.28 };
const MARGEM = 18;

async function jpeg(c: HTMLCanvasElement): Promise<Uint8Array> {
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.92));
  if (!b) throw new Error("Não foi possível preparar o PDF.");
  return new Uint8Array(await b.arrayBuffer());
}

export async function pdfDeCanvas(origem: HTMLCanvasElement): Promise<Blob> {
  const larguraUtil = A4_PAISAGEM.w - 2 * MARGEM, alturaUtil = A4_PAISAGEM.h - 2 * MARGEM;
  // cabe na largura; se a altura não couber numa página, encolhe até a metade antes de cortar em páginas
  const escalaLargura = larguraUtil / origem.width;
  const escala = Math.max(Math.min(escalaLargura, alturaUtil / origem.height), escalaLargura * 0.5);
  const fatiaPx = Math.floor(alturaUtil / escala);
  const paginas: { img: Uint8Array; w: number; h: number }[] = [];
  // sobra de poucos pixels (arredondamento) vai junto da última página, sem gerar página quase vazia
  const nPaginas = Math.max(1, Math.ceil((origem.height - 8) / fatiaPx));
  for (let i = 0, y = 0; i < nPaginas; i++, y += fatiaPx) {
    const h = i === nPaginas - 1 ? origem.height - y : fatiaPx;
    const c = document.createElement("canvas");
    c.width = origem.width;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar o PDF.");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(origem, 0, y, origem.width, h, 0, 0, origem.width, h);
    paginas.push({ img: await jpeg(c), w: c.width, h });
  }

  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const offsets: number[] = [];
  let tamanho = 0;
  const add = (p: Uint8Array | string) => { const b = typeof p === "string" ? enc.encode(p) : p; partes.push(b); tamanho += b.length; };
  const obj = (n: number, corpo: () => void) => { offsets[n] = tamanho; add(`${n} 0 obj\n`); corpo(); add("\nendobj\n"); };

  add("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  // 1 catálogo, 2 páginas, depois 3 objetos por página: página, conteúdo, imagem
  const ids = paginas.map((_, i) => ({ pagina: 3 + i * 3, conteudo: 4 + i * 3, imagem: 5 + i * 3 }));
  obj(1, () => add("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => add(`<< /Type /Pages /Count ${paginas.length} /Kids [${ids.map((x) => `${x.pagina} 0 R`).join(" ")}] >>`));
  paginas.forEach((p, i) => {
    const w = p.w * escala, h = p.h * escala;
    const x = (A4_PAISAGEM.w - w) / 2, y = A4_PAISAGEM.h - MARGEM - h; // encostada no topo
    obj(ids[i].pagina, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_PAISAGEM.w} ${A4_PAISAGEM.h}] `
      + `/Resources << /XObject << /Im${i} ${ids[i].imagem} 0 R >> >> /Contents ${ids[i].conteudo} 0 R >>`));
    const desenho = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im${i} Do Q`;
    obj(ids[i].conteudo, () => add(`<< /Length ${desenho.length} >>\nstream\n${desenho}\nendstream`));
    obj(ids[i].imagem, () => {
      add(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 `
        + `/Filter /DCTDecode /Length ${p.img.length} >>\nstream\n`);
      add(p.img);
      add("\nendstream");
    });
  });
  const total = 3 + paginas.length * 3;
  const xref = tamanho;
  add(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) add(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(partes as BlobPart[], { type: "application/pdf" });
}
