import Link from "next/link";
import type { CartaoInicio } from "@/lib/inicio";

// Primeiro bloco do Início. Cada cartão é uma região com o nome do rótulo; se a
// consulta falhou, só ele mostra "Indisponível" (nunca R$ 0,00).
export type EstadoCartao =
  | { ok: true; cartao: CartaoInicio }
  | { ok: false; rotulo: string; mensagem: string; link: { href: string; texto: string } };

export default function CartoesInicio({ cartoes }: { cartoes: EstadoCartao[] }) {
  return (
    <div className="grid gap-2 md:grid-cols-3 md:gap-4">
      {cartoes.map((c, i) => {
        const rotulo = c.ok ? c.cartao.rotulo : c.rotulo;
        const link = c.ok ? c.cartao.link : c.link;
        return (
          <section key={rotulo} aria-labelledby={`cartao-inicio-${i}`} className="vidro-soberano grid min-w-0 content-start gap-0.5 p-3 md:gap-1 md:p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={`cartao-inicio-${i}`} className="text-xs uppercase tracking-[0.12em]" style={{ color: "var(--grafite)" }}>{rotulo}</h2>
              <Link href={link.href} className="py-1 text-xs underline-offset-2 hover:underline" style={{ color: "var(--ouro)" }}>{link.texto}</Link>
            </div>
            {c.ok ? (
              <>
                <p className="numero-soberano text-xl md:text-3xl">{c.cartao.valor}</p>
                <p className="text-xs md:text-sm [overflow-wrap:anywhere]" style={{ color: c.cartao.alerta ? "var(--telha)" : "var(--grafite)" }}>{c.cartao.contexto}</p>
              </>
            ) : (
              <>
                <p className="serifa text-xl md:text-2xl">Indisponível</p>
                <p role="alert" className="text-xs md:text-sm" style={{ color: "var(--telha)" }}>{c.mensagem}</p>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
