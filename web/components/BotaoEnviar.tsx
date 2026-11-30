"use client";

import clsx from "clsx";
import { LoaderCircle } from "lucide-react";
import { useFormStatus } from "react-dom";

/**
 * Botão de envio de um <form action={…}> com retorno na hora (lei de Doherty): enquanto a ação roda, fica desabilitado
 * (sem envio duplo), com `aria-busy`, o ícone girando e o texto `enviando` ("Saindo…", "Salvando…").
 * `soIcone`: botão só com ícone (o rótulo vem de `aria-label`); enquanto envia, o ícone vira o girando.
 */
export function BotaoEnviar({ children, enviando, className, soIcone, ...p }: {
  children: React.ReactNode; enviando: string; className?: string; soIcone?: boolean;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type" | "children">) {
  const { pending } = useFormStatus();
  return (
    <button {...p} type="submit" disabled={pending || p.disabled} aria-busy={pending || undefined}
      title={pending ? enviando : p.title} className={clsx(className, pending && "cursor-progress")}>
      {pending
        ? (soIcone
          ? <><LoaderCircle className="size-4 animate-spin" aria-hidden /><span className="sr-only">{enviando}</span></>
          : <><LoaderCircle className="size-4 animate-spin" aria-hidden />{enviando}</>)
        : children}
    </button>
  );
}
