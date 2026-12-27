import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  constructor: vi.fn(),
  generateContent: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: sdk.generateContent };

    constructor(options: unknown) {
      sdk.constructor(options);
    }
  },
}));

import {
  ExtractionProviderError,
  GeminiExtractionProvider,
  GEMINI_REQUEST_TIMEOUT_MS,
  ProviderConfigurationError,
} from "./provider";

type CapturedSdkOptions = {
  httpOptions: {
    timeout: number;
    retryOptions: { attempts: number };
    fetch: typeof globalThis.fetch;
  };
};

function capturedOptions() {
  return sdk.constructor.mock.calls[0]?.[0] as CapturedSdkOptions;
}

const input = { note: "Check the project plan.", referenceDate: "2026-12-23" };

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-key-not-a-secret");
  sdk.constructor.mockClear();
  sdk.generateContent.mockReset();
  sdk.generateContent.mockResolvedValue({ text: '{"summary":"ok","actions":[]}' });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Gemini provider request lifecycle", () => {
  it("uses the verified model by default and honors explicit model configuration", async () => {
    vi.stubEnv("GEMINI_MODEL", "");
    await new GeminiExtractionProvider().generate(input);
    expect(sdk.generateContent).toHaveBeenLastCalledWith(
      expect.objectContaining({ model: "gemini-3.5-flash-lite" }),
    );

    vi.stubEnv("GEMINI_MODEL", "custom-test-model");
    await new GeminiExtractionProvider().generate(input);
    expect(sdk.generateContent).toHaveBeenLastCalledWith(
      expect.objectContaining({ model: "custom-test-model" }),
    );
  });

  it("uses a 20-second SDK timeout and disables automatic retries", async () => {
    await new GeminiExtractionProvider().generate(input);

    expect(sdk.constructor).toHaveBeenCalledWith(
      expect.objectContaining({
        httpOptions: expect.objectContaining({
          timeout: GEMINI_REQUEST_TIMEOUT_MS,
          retryOptions: { attempts: 1 },
        }),
      }),
    );
    expect(GEMINI_REQUEST_TIMEOUT_MS).toBe(20_000);
    expect(sdk.generateContent).toHaveBeenCalledTimes(1);
  });

  it("passes request cancellation through to the SDK", async () => {
    const controller = new AbortController();
    await new GeminiExtractionProvider().generate({
      ...input,
      signal: controller.signal,
    });

    expect(sdk.generateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({ abortSignal: controller.signal }),
      }),
    );
  });

  it("maps 429 and forwards a safe Retry-After delay without retrying", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(null, { status: 429, headers: { "Retry-After": "45" } }),
      ),
    );
    sdk.generateContent.mockImplementationOnce(async () => {
      const { httpOptions } = capturedOptions();
      await httpOptions.fetch("https://generativelanguage.googleapis.com", {
        method: "POST",
      });
      throw Object.assign(new Error("provider quota detail"), { status: 429 });
    });

    await expect(new GeminiExtractionProvider().generate(input)).rejects.toMatchObject({
      category: "rate_limit",
      retryAfterSeconds: 45,
    });
    expect(sdk.generateContent).toHaveBeenCalledTimes(1);
  });

  it.each([
    { status: 401, category: "authentication" },
    { status: 403, category: "authentication" },
    { status: 500, category: "provider" },
  ] as const)("maps HTTP $status without returning provider details", async ({ status, category }) => {
    sdk.generateContent.mockRejectedValueOnce(
      Object.assign(new Error("private provider response"), { status }),
    );

    await expect(new GeminiExtractionProvider().generate(input)).rejects.toMatchObject({
      category,
    });
  });

  it("maps SDK timeout, network, and unexpected errors safely", async () => {
    sdk.generateContent.mockRejectedValueOnce(
      Object.assign(new Error("request timed out"), { name: "RequestTimeoutError" }),
    );
    await expect(new GeminiExtractionProvider().generate(input)).rejects.toMatchObject({
      category: "timeout",
    });

    sdk.generateContent.mockRejectedValueOnce(new TypeError("network detail"));
    await expect(new GeminiExtractionProvider().generate(input)).rejects.toMatchObject({
      category: "network",
    });

    sdk.generateContent.mockRejectedValueOnce(new Error("private provider detail"));
    await expect(new GeminiExtractionProvider().generate(input)).rejects.toMatchObject({
      category: "provider",
    });
  });

  it("fails safely when credentials are missing without constructing the SDK", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");

    await expect(new GeminiExtractionProvider().generate(input)).rejects.toBeInstanceOf(
      ProviderConfigurationError,
    );
    expect(sdk.constructor).not.toHaveBeenCalled();
  });

  it("does not include raw errors in the mapped provider error", async () => {
    sdk.generateContent.mockRejectedValueOnce(
      Object.assign(new Error("sensitive provider payload"), { status: 429 }),
    );

    try {
      await new GeminiExtractionProvider().generate(input);
      throw new Error("expected provider failure");
    } catch (error) {
      expect(error).toBeInstanceOf(ExtractionProviderError);
      expect((error as Error).message).not.toContain("sensitive provider payload");
    }
  });
});
