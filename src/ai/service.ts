import "server-only";
import { InvalidModelOutputError, parseModelDraft, type ExtractionDraft } from "./contracts";
import type { ExtractionProvider } from "./provider";

export async function analyseNote(
  provider: ExtractionProvider,
  note: string,
  referenceDate: string,
  signal?: AbortSignal,
): Promise<ExtractionDraft> {
  const raw = await provider.generate({ note, referenceDate, signal });
  try {
    return parseModelDraft(raw, note);
  } catch (error) {
    if (error instanceof InvalidModelOutputError) throw error;
    throw new InvalidModelOutputError();
  }
}
