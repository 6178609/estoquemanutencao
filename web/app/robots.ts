import type { MetadataRoute } from "next";

/** Site interno: nenhum buscador indexa nada (a página já tem `noindex`; o robots.txt deixa isso explícito). */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
