"use client";

import clsx from "clsx";

import { FOTO_LADO, FOTO_QUALIDADE, iniciais } from "@/lib/agendaHh/regras";

/**
 * Foto do técnico num padrão único (pedido do usuário, 06/12/2026): todas no mesmo círculo, enquadradas pelo terço de cima (onde fica
 * o rosto), com o aro verde da marca e o mesmo acabamento; sem foto, as iniciais no verde da marca, com o mesmo aro.
 */
export function Avatar({ nome, foto, tamanho = 44, className }: { nome: string; foto?: string; tamanho?: number; className?: string }) {
  return (
    <span className={clsx("grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-semibold tracking-wide ring-2 ring-[var(--tinta)] ring-offset-2 ring-offset-transparent",
      foto ? "bg-white" : "bg-[var(--tinta)] text-[var(--tinta-texto)]", className)}
      style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.38) }}>
      {foto
        // eslint-disable-next-line @next/next/no-img-element -- data URL pequena guardada no cadastro
        ? <img src={foto} alt="" loading="lazy" decoding="async" className="size-full object-cover" style={{ objectPosition: FOCO_FOTO, filter: "saturate(0.95) contrast(1.04)" }} />
        : <span aria-hidden>{iniciais(nome)}</span>}
    </span>
  );
}

/** Enquadramento das fotos: centro na horizontal, terço de cima na vertical (rosto). */
export const FOCO_FOTO = "50% 28%";

/**
 * Reduz a imagem no navegador (como o resizeImage do app original): no máximo `lado` px no maior lado, JPEG.
 * Aceita um arquivo ou uma data URL (fotos do backup antigo).
 */
export function reduzirImagem(origem: Blob | string, lado = FOTO_LADO, qualidade = FOTO_QUALIDADE, quadrada = false): Promise<string> {
  return new Promise((ok, falha) => {
    const carregar = (src: string) => {
      const img = new Image();
      img.onerror = () => falha(new Error("Imagem ilegível"));
      img.onload = () => {
        // quadrada (foto nova do técnico): recorte do quadrado central, puxado para cima no retrato (rosto), no mesmo tamanho para todos
        const corte = Math.min(img.width, img.height);
        const [sx, sy, sw, sh] = quadrada
          ? [(img.width - corte) / 2, img.height > img.width ? (img.height - corte) * 0.2 : (img.height - corte) / 2, corte, corte]
          : [0, 0, img.width, img.height];
        const escala = Math.min(1, lado / Math.max(sw, sh));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(sw * escala));
        c.height = Math.max(1, Math.round(sh * escala));
        const ctx = c.getContext("2d");
        if (!ctx) { falha(new Error("Sem canvas")); return; }
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        ok(c.toDataURL("image/jpeg", qualidade));
      };
      img.src = src;
    };
    if (typeof origem === "string") carregar(origem);
    else {
      const r = new FileReader();
      r.onerror = () => falha(new Error("Arquivo ilegível"));
      r.onload = () => carregar(String(r.result));
      r.readAsDataURL(origem);
    }
  });
}

/** Baixa um texto/JSON como arquivo. */
export function baixarArquivo(nome: string, conteudo: BlobPart, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Rótulo pequeno de campo de filtro + controle (select ou data), no padrão do site. */
export const CONTROLE = "h-11 w-full rounded-xl border border-borda bg-superficie-2 px-3 text-[14px] transition focus:border-[var(--acao)] focus:bg-superficie";

export function Filtro({ rotulo, children, className }: { rotulo: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={clsx("block min-w-0", className)}>
      <span className="mb-1 block text-[12.5px] font-semibold text-texto-2">{rotulo}</span>
      {children}
    </label>
  );
}
