import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({ analyseNote: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("../../../src/ai/service", () => ({
  analyseNote: service.analyseNote,
}));
vi.mock("../../../src/ai/provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/ai/provider")>();
  return {
    ...actual,
    GeminiExtractionProvider: class {},
  };
});

import { POST } from "./route";
import { ExtractionProviderError } from "../../../src/ai/provider";

function analysisRequest() {
  return new Request("http://localhost/api/analyse", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ note: "The project review is next week." }),
  });
}

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-key-not-a-secret");
  service.analyseNote.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/analyse provider failure responses", () => {
  it("returns a safe 429 response and forwards Retry-After", async () => {
    service.analyseNote.mockRejectedValueOnce(
      new ExtractionProviderError("rate_limit", 45),
    );

    const response = await POST(analysisRequest());
    const payload = await response.json();

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("45");
    expect(payload.error.message).toContain("45 seconds");
    expect(JSON.stringify(payload)).not.toContain("test-key-not-a-secret");
  });

  it("returns a clear rate-limit message when Retry-After is not provided", async () => {
    service.analyseNote.mockRejectedValueOnce(
      new ExtractionProviderError("rate_limit"),
    );

    const response = await POST(analysisRequest());
    const payload = await response.json();

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBeNull();
    expect(payload.error.message).toContain("usage limit has been reached");
  });

  it("does not pass private note contents into error responses", async () => {
    service.analyseNote.mockRejectedValueOnce(
      new ExtractionProviderError("provider"),
    );
    const request = analysisRequest();
    const response = await POST(request);
    const payload = await response.json();

    expect(response.status).toBe(502);
    expect(JSON.stringify(payload)).not.toContain("The project review");
  });
});
