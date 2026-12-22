import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SairBotao from "@/components/sair-botao";
import TemaToggle from "@/components/tema-toggle";
import FeedbackProvider from "@/components/feedback";
import ComandoMenu from "@/components/comando-menu";
import MenuConta from "@/components/menu-conta";
import { AbasArea, AreasInferior, AreasTopo } from "@/components/navegacao-areas";

export default async function ProtegidoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <FeedbackProvider>
    <div className="min-h-screen">
      <header
        className="cabecalho-atelie sticky top-0 z-20 border-b"
        style={{ borderColor: "var(--borda)" }}
      >
        <div className="mx-auto flex max-w-5xl items-center gap-x-4 px-4 py-3 lg:gap-x-8">
          <span className="serifa text-lg font-semibold" style={{ color: "var(--giz)" }}>
            Ateliê
          </span>
          <AreasTopo />
          <div className="ml-auto flex items-center gap-2 text-sm sm:gap-3" style={{ color: "var(--grafite)" }}>
            <Link
              href="/importar"
              aria-label="Enviar arquivo"
              className="botao-soberano inline-flex min-h-10 items-center whitespace-nowrap text-sm !px-3"
            >
              Enviar<span className="hidden sm:inline">&nbsp;arquivo</span>
            </Link>
            <ComandoMenu />
            <MenuConta email={user.email ?? ""}>
              <TemaToggle />
              <SairBotao />
            </MenuConta>
          </div>
        </div>
        <AbasArea />
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-8 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8">{children}</main>
      <AreasInferior />
    </div>
    </FeedbackProvider>
  );
}
