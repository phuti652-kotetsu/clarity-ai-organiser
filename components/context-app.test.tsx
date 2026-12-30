// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContextApp from "./context-app";
import type { ExtractionDraft } from "../src/ai/contracts";

const sourceNote = "Review the follow-up next week.";
const apiDraft: ExtractionDraft = {
  summary: "Review the follow-up next week.",
  actions: [
    {
      title: "Review the follow-up",
      owner: null,
      dueDate: null,
      dueText: "next week",
      dueCertainty: "relative",
      evidenceQuote: sourceNote,
    },
  ],
};

let analysisResponse: ExtractionDraft;
let fetchMock: ReturnType<typeof vi.fn>;

function response(payload: unknown, ok = true, status = ok ? 200 : 500) {
  return {
    ok,
    status,
    json: async () => payload,
  } as Response;
}

async function defaultFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = String(input);
  const method = init?.method ?? "GET";
  if (url === "/api/projects") return response({ data: [] });
  if (url.startsWith("/api/tasks?")) return response({ data: { today: "2026-03-16", tasks: [] } });
  if (url === "/api/analyse") return response({ data: analysisResponse });
  if (url === "/api/notes" && method === "POST") {
    return response({ data: { note: { id: "saved-note" }, tasks: [] } });
  }
  throw new Error(`Unexpected request: ${method} ${url}`);
}

function setupFetch() {
  fetchMock = vi.fn(defaultFetch);
  vi.stubGlobal("fetch", fetchMock);
}

async function analyseFixture() {
  render(<ContextApp />);
  fireEvent.click(screen.getByRole("button", { name: "Capture" }));
  fireEvent.change(screen.getByLabelText("Your note"), { target: { value: sourceNote } });
  fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));
  await screen.findByRole("heading", { name: "Review before saving" });
}

beforeEach(() => {
  analysisResponse = apiDraft;
  setupFetch();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("capture and review workflow", () => {
  it("keeps analysis as a draft, accepts user corrections, then saves them", async () => {
    await analyseFixture();

    expect(screen.getByText("Date not confirmed · no calendar date has been inferred")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/notes" && init?.method === "POST")).toBe(false);

    fireEvent.change(screen.getByLabelText("Summary"), {
      target: { value: "The team will review the follow-up." },
    });
    fireEvent.change(screen.getByLabelText("Action title"), {
      target: { value: "Review the updated follow-up" },
    });
    fireEvent.change(screen.getByLabelText("Owner"), { target: { value: "Phuti" } });
    fireEvent.change(screen.getByLabelText(/Confirmed due date/), {
      target: { value: "2026-03-20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note and actions" }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/notes" && init?.method === "POST")).toBe(true);
    });
    const saveCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === "/api/notes" && init?.method === "POST",
    );
    const savedInput = JSON.parse(String(saveCall?.[1]?.body)) as {
      originalText: string;
      reviewedSummary: string;
      tasks: Array<Record<string, unknown>>;
    };
    expect(savedInput).toMatchObject({
      originalText: sourceNote,
      reviewedSummary: "The team will review the follow-up.",
      tasks: [
        {
          title: "Review the updated follow-up",
          owner: "Phuti",
          dueDate: "2026-03-20",
          dueText: "2026-03-20",
          dueCertainty: "explicit",
          priority: "normal",
        },
      ],
    });
  });

  it("scrolls the review summary into view when analysis returns", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      await analyseFixture();
      const reviewSection = screen
        .getByRole("heading", { name: "Review before saving" })
        .closest("section");

      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(reviewSection);
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "start",
      });

      fireEvent.change(screen.getByLabelText("Action title"), {
        target: { value: "Updated action title" },
      });
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("saves a note with zero actions when analysis finds no tasks", async () => {
    analysisResponse = { summary: "A useful note without follow-up.", actions: [] };
    await analyseFixture();

    expect(screen.getByText("No action items found.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save note and actions" }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/notes" && init?.method === "POST")).toBe(true);
    });
    const saveCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === "/api/notes" && init?.method === "POST",
    );
    expect(JSON.parse(String(saveCall?.[1]?.body)).tasks).toEqual([]);
  });

  it("allows adding a manual action to an analysis draft", async () => {
    analysisResponse = { summary: "A note with a manually added action.", actions: [] };
    await analyseFixture();
    fireEvent.click(screen.getByRole("button", { name: "Add an action" }));
    fireEvent.change(screen.getByLabelText("Action title"), {
      target: { value: "Prepare the follow-up" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note and actions" }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/notes" && init?.method === "POST")).toBe(true);
    });
    const saveCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === "/api/notes" && init?.method === "POST",
    );
    expect(JSON.parse(String(saveCall?.[1]?.body)).tasks).toMatchObject([
      {
        title: "Prepare the follow-up",
        owner: null,
        dueDate: null,
        dueText: null,
        dueCertainty: "unknown",
        priority: "normal",
        evidenceQuote: null,
      },
    ]);
  });

  it("invalidates the review draft if the source note changes", async () => {
    await analyseFixture();
    fireEvent.change(screen.getByLabelText("Your note"), {
      target: { value: "A different source note." },
    });

    expect(screen.queryByRole("heading", { name: "Review before saving" })).toBeNull();
    expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/notes" && init?.method === "POST")).toBe(false);
  });

  it("preserves the input note when analysis fails", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/analyse") {
        return response({ error: { message: "Analysis is unavailable." } }, false);
      }
      if (url === "/api/projects") {
        return response({ data: [{ id: "preserved-project", name: "Preserved project" }] });
      }
      if (url.startsWith("/api/tasks?")) return response({ data: { today: "2026-03-16", tasks: [] } });
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<ContextApp />);
    fireEvent.click(screen.getByRole("button", { name: "Capture" }));
    await screen.findByRole("option", { name: "Preserved project" });
    fireEvent.change(screen.getByLabelText(/Project/), {
      target: { value: "preserved-project" },
    });
    fireEvent.change(screen.getByLabelText("Your note"), { target: { value: sourceNote } });
    fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe(sourceNote);
    expect((screen.getByLabelText(/Project/) as HTMLSelectElement).value).toBe("preserved-project");
  });

  it.each([
    { status: 401, message: "The AI service rejected its server credentials." },
    { status: 429, message: "The provider's usage limit has been reached. Try again later." },
    { status: 500, message: "The AI service could not complete the request." },
  ])("returns to a usable state after HTTP $status", async ({ status, message }) => {
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === "/api/analyse") {
        return response({ error: { message } }, false, status);
      }
      return defaultFetch(input, init);
    });

    render(<ContextApp />);
    fireEvent.click(screen.getByRole("button", { name: "Capture" }));
    fireEvent.change(screen.getByLabelText("Your note"), { target: { value: sourceNote } });
    fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));

    expect((await screen.findByRole("alert")).textContent).toContain(message);
    expect(screen.getByRole("button", { name: "Analyse note" }).hasAttribute("disabled")).toBe(false);
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe(sourceNote);
    expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/notes" && init?.method === "POST")).toBe(false);
  });

  it("recovers from a network exception and allows retry", async () => {
    let attempts = 0;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === "/api/analyse") {
        attempts += 1;
        if (attempts === 1) throw new TypeError("network failure");
        return response({ data: apiDraft });
      }
      return defaultFetch(input, init);
    });

    render(<ContextApp />);
    fireEvent.click(screen.getByRole("button", { name: "Capture" }));
    fireEvent.change(screen.getByLabelText("Your note"), { target: { value: sourceNote } });
    fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));
    expect(await screen.findByRole("alert")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it("ends the loading state and reports a client timeout", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((input, init) => {
      if (String(input) === "/api/analyse") {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason),
            { once: true },
          );
        });
      }
      return defaultFetch(input, init);
    });

    render(<ContextApp />);
    fireEvent.click(screen.getByRole("button", { name: "Capture" }));
    fireEvent.change(screen.getByLabelText("Your note"), { target: { value: sourceNote } });
    fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));
    expect(screen.getByRole("button", { name: /Analysing note/ })).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(screen.getByRole("alert").textContent).toContain("Analysis timed out.");
    expect(screen.getByRole("button", { name: "Analyse note" }).hasAttribute("disabled")).toBe(false);
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe(sourceNote);
  });

  it("ignores an analysis response after the note changes while it is pending", async () => {
    let finishAnalysis: ((value: Response) => void) | undefined;
    let attempts = 0;
    fetchMock.mockImplementation((input, init) => {
      if (String(input) === "/api/analyse") {
        attempts += 1;
        if (attempts > 1) {
          return Promise.resolve(
            response({
              data: {
                summary: "Analysis of the latest note.",
                actions: [],
              },
            }),
          );
        }
        return new Promise<Response>((resolve) => {
          finishAnalysis = resolve;
        });
      }
      return defaultFetch(input, init);
    });

    render(<ContextApp />);
    fireEvent.click(screen.getByRole("button", { name: "Capture" }));
    fireEvent.change(screen.getByLabelText("Your note"), { target: { value: sourceNote } });
    fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));
    fireEvent.change(screen.getByLabelText("Your note"), {
      target: { value: "The latest note content." },
    });

    expect(screen.getByRole("button", { name: "Analyse note" }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Analyse note" }));
    await screen.findByRole("heading", { name: "Review before saving" });
    expect((screen.getByLabelText("Summary") as HTMLTextAreaElement).value).toBe(
      "Analysis of the latest note.",
    );
    await act(async () => {
      finishAnalysis?.(response({ data: apiDraft }));
    });

    expect((screen.getByLabelText("Summary") as HTMLTextAreaElement).value).toBe(
      "Analysis of the latest note.",
    );
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe("The latest note content.");
  });

  it("blocks duplicate submissions and validates the analysis payload", async () => {
    let finishAnalysis: ((value: Response) => void) | undefined;
    fetchMock.mockImplementation((input, init) => {
      if (String(input) === "/api/analyse") {
        return new Promise<Response>((resolve) => {
          finishAnalysis = resolve;
        });
      }
      return defaultFetch(input, init);
    });

    render(<ContextApp />);
    fireEvent.click(screen.getByRole("button", { name: "Capture" }));
    fireEvent.change(screen.getByLabelText("Your note"), { target: { value: sourceNote } });
    const form = screen.getByLabelText("Your note").closest("form");
    fireEvent.submit(form!);
    fireEvent.submit(form!);
    expect(fetchMock.mock.calls.filter(([url]) => String(url) === "/api/analyse")).toHaveLength(1);
    await act(async () => {
      finishAnalysis?.(response({ data: { summary: null, actions: [] } }));
    });

    expect(screen.getByRole("alert").textContent).toContain("invalid response");
    expect(screen.queryByRole("heading", { name: "Review before saving" })).toBeNull();
    expect(screen.getByRole("button", { name: "Analyse note" }).hasAttribute("disabled")).toBe(false);
    expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/notes" && init?.method === "POST")).toBe(false);
  });
});
