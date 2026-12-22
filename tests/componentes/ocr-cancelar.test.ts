import { expect, test, vi } from 'vitest';
const { recognize, terminate } = vi.hoisted(() => ({ recognize: vi.fn(), terminate: vi.fn(async () => {}) }));
vi.mock('tesseract.js', () => ({ createWorker: async () => ({ recognize, terminate }) }));
import { reconhecerPagina } from '@/lib/ocr-financeiro';

test('cancelar durante o reconhecimento encerra na hora, sem esperar o limite de 90 segundos', async () => {
  recognize.mockReturnValue(new Promise(() => {}));
  const controle = new AbortController();
  const leitura = reconhecerPagina({ width: 10, height: 10 } as HTMLCanvasElement, { ocr: true, sinal: controle.signal });
  const resultado = expect(leitura).rejects.toMatchObject({ name: 'AbortError' });
  await vi.waitFor(() => expect(recognize).toHaveBeenCalled());
  controle.abort();
  await resultado;
  expect(terminate).toHaveBeenCalled();
});
