import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../../../src/db", () => ({ getDatabase: vi.fn(() => ({})) }));
vi.mock("../../../src/db/repository", () => ({
  MissingProjectError: class MissingProjectError extends Error {},
  listNoteSummaries: vi.fn(),
  saveReviewedNote: vi.fn(),
}));

import { POST } from "./route";
import { saveReviewedNote } from "../../../src/db/repository";

const validReview = {
  originalText: "Please review the onboarding flow.",
  reviewedSummary: "Review the onboarding flow.",
  projectId: null,
  tasks: [],
};

function requestWithBody(body: string) {
  return new Request("http://localhost/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

describe("POST /api/notes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects malformed or blank reviews before persistence", async () => {
    const response = await POST(requestWithBody(JSON.stringify({ ...validReview, originalText: "  " })));

    expect(response.status).toBe(400);
    expect(saveReviewedNote).not.toHaveBeenCalled();
  });

  it("persists only an explicitly submitted reviewed note", async () => {
    vi.mocked(saveReviewedNote).mockReturnValue({
      note: { id: "note-1" },
      tasks: [],
    } as never);

    const response = await POST(requestWithBody(JSON.stringify(validReview)));
    const result = await response.json();

    expect(response.status).toBe(201);
    expect(result.data.note.id).toBe("note-1");
    expect(saveReviewedNote).toHaveBeenCalledOnce();
    expect(saveReviewedNote).toHaveBeenCalledWith({}, expect.objectContaining(validReview));
  });

  it("returns a safe error when persistence fails", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(saveReviewedNote).mockImplementation(() => {
      throw new Error("private database detail");
    });

    const response = await POST(requestWithBody(JSON.stringify(validReview)));
    const result = await response.json();

    expect(response.status).toBe(500);
    expect(result.error.message).toBe("The note could not be saved. No changes were kept.");
    expect(JSON.stringify(result)).not.toContain("private database detail");
    logError.mockRestore();
  });
});
