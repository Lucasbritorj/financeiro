// Erros das RPCs chegam com hint de remediação (padrão FW4xx do backend).
// Fonte única da formatação — não repetir a concatenação nos componentes.
//
// O parâmetro é `unknown` porque a maior parte das chamadas vem de `catch`, e
// `catch (e)` produz `unknown` em TS estrito. Com a assinatura antiga
// (`ErroComHint`) o build quebrava em use-importacao.ts:76 e :202 — dois
// `catch` que precisavam justamente desta função. Estreitar aqui, na borda,
// conserta os dois e qualquer `catch` futuro; castar no call site só espalharia
// o problema.

export type ErroComHint = { message: string; hint?: string | null; code?: string };

function temMensagem(e: unknown): e is ErroComHint {
  return (
    typeof e === "object" &&
    e !== null &&
    "message" in e &&
    typeof (e as { message: unknown }).message === "string"
  );
}

/** Recusa prevista pelo próprio app: leva código de negócio para o motivo aparecer na tela. */
export function erroPrevisto(mensagem: string): Error {
  return Object.assign(new Error(mensagem), { code: "FW400" });
}

// Erros das bibliotecas de leitura vêm em inglês; só o texto escrito pelo app (Error comum) passa direto.
function motivoDaLeitura(e: unknown): string {
  const nome = e instanceof Error || e instanceof DOMException ? e.name : "";
  if (nome === "PasswordException") return "o PDF tem senha. Salve uma cópia sem senha ou use OFX/CSV.";
  if (nome === "Error" && temMensagem(e)) return e.message;
  return "o arquivo está danificado ou não é do formato esperado. Baixe de novo ou use OFX/CSV.";
}

/** A leitura acontece no navegador, com o arquivo da própria pessoa: ela precisa saber por que falhou e o que fazer. */
export async function explicarLeitura<T>(nome: string, leitura: Promise<T>): Promise<T> {
  try {
    return await leitura;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw erroPrevisto("Leitura cancelada.");
    throw erroPrevisto(`Falha ao ler "${nome}": ${motivoDaLeitura(e)}`);
  }
}

export function mensagemDeErro(error: unknown): string {
  if (!temMensagem(error)) {
    // Nada lançável foi reconhecido (string solta, throw de valor primitivo,
    // rejeição sem Error). Mensagem genérica em vez de "undefined" na tela.
    return "Erro inesperado. Tente de novo.";
  }
  const auth: Record<string,string> = {
    invalid_credentials: 'E-mail ou senha inválidos.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde antes de tentar novamente.',
    over_email_send_rate_limit: 'Aguarde antes de solicitar outro e-mail.',
    weak_password: 'Escolha uma senha mais forte.',
    same_password: 'Escolha uma senha diferente da atual.',
    otp_expired: 'O link expirou. Solicite outro link.',
    user_already_exists: 'Confira seu e-mail ou recupere o acesso à sua conta.',
  };
  if(error.code && Object.hasOwn(auth,error.code))return auth[error.code];
  // Somente erros de negócio controlados pelas RPCs podem chegar à interface.
  if(!/^FW4\d{2}$/.test(error.code??'')||/\bSELECT\b/i.test(error.message))return 'Erro inesperado. Tente de novo.';
  return error.hint ? `${error.message} ${error.hint}` : error.message;
}
