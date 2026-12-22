import { formatarCentavos } from "@/lib/money";
import type { Carteira } from "@/lib/dashboard-dados";

// Regime de CAIXA: o que está de fato na carteira agora. As contas a pagar
// (faturas de cartão + boletos) têm seção própria no Início. Compra no crédito
// ou boleto só bate no caixa quando pago: sem duplicata.
export default function CarteiraCaixa({ carteira }: { carteira: Carteira | null }) {
  if (carteira === null) {
    return (
      <section className="vidro-soberano min-w-0 p-6">
        <h2 className="serifa text-lg font-medium">Carteira</h2>
        <p role="alert" className="mt-3 text-sm" style={{ color: "var(--telha)" }}>
          Indisponível: não foi possível ler a carteira. Nenhum saldo está sendo mostrado.
        </p>
      </section>
    );
  }
  const { saldoCaixa, entradas, saidasAvista, faturasPagas, boletosPagos } = carteira;

  return (
    <section className="vidro-soberano min-w-0 p-6">
      <header className="mb-4 flex items-baseline justify-between">
        <h2 className="serifa text-lg font-medium">Carteira</h2>
        <span className="text-xs" style={{ color: "var(--grafite)" }}>
          saldo de caixa
        </span>
      </header>
      <p
        className="numero-soberano text-3xl font-medium"
        style={{ color: saldoCaixa >= 0 ? "var(--verde)" : "var(--telha)" }}
      >
        {formatarCentavos(saldoCaixa)}
      </p>
      <dl className="mt-5 grid gap-2 text-sm">
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
          <dt style={{ color: "var(--grafite)" }}>Entradas</dt>
          <dd className="numero-soberano ml-auto" style={{ color: "var(--verde)" }}>
            +{formatarCentavos(entradas)}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
          <dt style={{ color: "var(--grafite)" }}>Gastos à vista (pix/débito/dinheiro)</dt>
          <dd className="numero-soberano ml-auto">−{formatarCentavos(saidasAvista)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
          <dt style={{ color: "var(--grafite)" }}>Faturas pagas</dt>
          <dd className="numero-soberano ml-auto">−{formatarCentavos(faturasPagas)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
          <dt style={{ color: "var(--grafite)" }}>Boletos pagos</dt>
          <dd className="numero-soberano ml-auto">−{formatarCentavos(boletosPagos)}</dd>
        </div>
      </dl>
      <p className="mt-4 text-xs leading-relaxed" style={{ color: "var(--grafite)" }}>
        Compras no crédito e boletos não saem do caixa na hora — só quando você
        paga. Por isso o gasto e o pagamento nunca contam em dobro.
      </p>
    </section>
  );
}
