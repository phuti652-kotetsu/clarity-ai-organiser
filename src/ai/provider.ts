import "server-only";
import { GoogleGenAI } from "@google/genai";
import { geminiResponseSchema } from "./contracts";
import { extractionSystemInstruction, makeExtractionInput } from "./prompts";

export type ExtractionProviderInput = {
  note: string;
  referenceDate: string;
  signal?: AbortSignal;
};

export interface ExtractionProvider {
  generate(input: ExtractionProviderInput): Promise<string>;
}

export const GEMINI_REQUEST_TIMEOUT_MS = 20_000;

export class ProviderConfigurationError extends Error {
  constructor() {
    super("Gemini is not configured.");
    this.name = "ProviderConfigurationError";
  }
}

export class ExtractionProviderError extends Error {
  constructor(
    readonly category:
      | "authentication"
      | "rate_limit"
      | "timeout"
      | "network"
      | "empty_response"
      | "provider",
    readonly retryAfterSeconds?: number,
  ) {
    super("Gemini could not complete the extraction request.");
    this.name = "ExtractionProviderError";
  }
}

export class GeminiExtractionProvider implements ExtractionProvider {
  async generate({ note, referenceDate, signal }: ExtractionProviderInput) {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new ProviderConfigurationError();
    }

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    let retryAfterSeconds: number | undefined;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          timeout: GEMINI_REQUEST_TIMEOUT_MS,
          retryOptions: { attempts: 1 },
          fetch: async (input, init) => {
            const response = await globalThis.fetch(input, init);
            if (response.status === 429) {
              retryAfterSeconds = parseRetryAfter(response.headers.get("retry-after"));
            }
            return response;
          },
        },
      });
      const response = await ai.models.generateContent({
        model,
        contents: makeExtractionInput(note, referenceDate),
        config: {
          systemInstruction: extractionSystemInstruction,
          responseMimeType: "application/json",
          responseSchema: geminiResponseSchema,
          temperature: 0.1,
          maxOutputTokens: 8_000,
          abortSignal: signal,
        },
      });

      if (!response.text?.trim()) {
        throw new ExtractionProviderError("empty_response");
      }
      return response.text;
    } catch (error) {
      if (error instanceof ExtractionProviderError) throw error;

      const status = getHttpStatus(error);
      if (status === 401 || status === 403) {
        throw new ExtractionProviderError("authentication");
      }
      if (status === 429) {
        throw new ExtractionProviderError("rate_limit", retryAfterSeconds);
      }
      if (isTimeoutError(error)) {
        throw new ExtractionProviderError("timeout");
      }
      if (error instanceof TypeError || isNetworkError(error)) {
        throw new ExtractionProviderError("network");
      }
      throw new ExtractionProviderError("provider");
    }
  }
}

function getHttpStatus(error: unknown) {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  const status = error.status;
  return typeof status === "number" ? status : undefined;
}

function isTimeoutError(error: unknown) {
  return (
    error instanceof DOMException && error.name === "TimeoutError"
  ) || (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error.name === "AbortError" || error.name === "RequestTimeoutError")
  );
}

function isNetworkError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "cause" in error &&
    error.cause instanceof Error
  );
}

function parseRetryAfter(value: string | null) {
  if (!value) return undefined;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds);
  }

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return undefined;
  const remainingSeconds = Math.ceil((timestamp - Date.now()) / 1_000);
  return remainingSeconds > 0 ? remainingSeconds : undefined;
}
