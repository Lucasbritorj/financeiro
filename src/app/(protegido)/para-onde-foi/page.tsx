import SeletorMes from "@/components/dashboard/seletor-mes";
import ParaOndeFoi from "@/components/para-onde-foi";
import { ehMesValido, mesCorrenteSaoPaulo } from "@/lib/dashboard-dados";
import { deslocarMes } from "@/lib/insights";
import { consultarParaOndeFoi } from "@/lib/para-onde-foi-consulta";
import { createClient } from "@/lib/supabase/server";

// Três meses completos: o mês corrente fica fora, porque ainda está correndo.
export default async function ParaOndeFoiPage({ searchParams }: { searchParams?: Promise<{ mes?: string }> } = {}) {
  const pedido = (await searchParams)?.mes;
  const limite = deslocarMes(mesCorrenteSaoPaulo(), -1);
  const ultimo = ehMesValido(pedido) && pedido < limite ? pedido : limite;
  const dados = await consultarParaOndeFoi(await createClient(), ultimo);
  return (
    <div className="grid min-w-0 gap-6">
      <header className="grid justify-items-start gap-2">
        <h1 className="serifa text-2xl font-medium">Para onde foi</h1>
        <SeletorMes mes={ultimo} proximoAtivo={ultimo < limite} base="/para-onde-foi" />
        <p className="text-sm" style={{ color: "var(--grafite)" }}>
          Três meses completos, até o mês escolhido. Cartão pelo mês da cobrança, movimentos à vista pela data.
        </p>
      </header>
      <ParaOndeFoi dados={dados} />
    </div>
  );
}
