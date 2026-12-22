"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AREAS, localizar, noCaminho, type Area } from "@/lib/navegacao";

// "page" na própria tela da área (a primeira aba); "true" quando a tela atual
// é outra aba dela. Client component só por causa do usePathname.
function marca(pathname: string, area: Area): "page" | "true" | undefined {
  if (noCaminho(pathname, area.href)) return "page";
  return localizar(pathname)?.area === area ? "true" : undefined;
}

// Cabeçalho (a partir de 1024 px). Abaixo disso fica display none e a barra
// inferior assume; os dois levam o mesmo nome "Áreas" porque só um aparece.
export function AreasTopo() {
  const pathname = usePathname();
  return (
    <nav aria-label="Áreas" className="hidden min-w-0 items-center gap-x-6 lg:flex">
      {AREAS.map((area) => {
        const atual = marca(pathname, area);
        return (
          <Link
            key={area.href}
            href={area.href}
            aria-current={atual}
            data-ativo={atual !== undefined}
            className="nav-link text-sm"
          >
            {area.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}

const ICONES: Record<string, string> = {
  "/dashboard": "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  "/transacoes": "M4 6h16M4 12h16M4 18h10",
  "/contas": "M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18",
  "/para-onde-foi": "M12 3a9 9 0 1 0 9 9h-9V3z M15 3.5A9 9 0 0 1 20.5 9H15V3.5z",
  "/planejamento": "M4 20V10M10 20V4M16 20v-8M22 20H2",
};

// Barra fixa embaixo (abaixo de 1024 px). Alvo de toque >= 44 px; respeita o
// recorte do iPhone por .barra-areas (globals.css).
export function AreasInferior() {
  const pathname = usePathname();
  return (
    <nav aria-label="Áreas" className="barra-areas">
      {AREAS.map((area) => {
        const atual = marca(pathname, area);
        return (
          <Link
            key={area.href}
            href={area.href}
            aria-current={atual}
            data-ativo={atual !== undefined}
            className="barra-areas-item"
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={ICONES[area.href]} />
            </svg>
            <span>{area.rotulo}</span>
          </Link>
        );
      })}
    </nav>
  );
}

// Telas da área atual, logo abaixo do cabeçalho. Links, não role=tab: cada
// aba é um endereço. Quebra de linha em vez de rolagem horizontal.
export function AbasArea() {
  const pathname = usePathname();
  const achada = localizar(pathname);
  if (!achada || achada.area.abas.length < 2) return null;
  return (
    <nav aria-label={`Telas de ${achada.area.rotulo}`} className="mx-auto flex max-w-5xl flex-wrap gap-x-5 gap-y-1 px-4 pb-2 pt-1">
      {achada.area.abas.map((aba) => {
        const ativa = aba === achada.aba;
        return (
          <Link
            key={aba.href}
            href={aba.href}
            aria-current={ativa ? "page" : undefined}
            data-ativo={ativa}
            className="nav-link py-1 text-sm"
          >
            {aba.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
