import { GoogleGenAI } from "@google/genai";
import { describe, expect, it, vi } from "vitest";

describe("Google GenAI SDK request timeout", () => {
  it("aborts a stalled fetch within the configured timeout without retrying", async () => {
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error("SDK did not provide an abort signal"));
            return;
          }
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
    );
    const client = new GoogleGenAI({
      apiKey: "test-key-not-a-secret",
      httpOptions: {
        timeout: 50,
        retryOptions: { attempts: 1 },
        fetch: fetchMock,
      },
    });

    await expect(
      client.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: "test",
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
