import { describe, expect, it } from "vitest";
import { projectInputSchema, saveReviewedNoteSchema, taskPatchSchema } from "./contracts";

describe("MVP mutation contracts", () => {
  it("accepts a reviewed note with no tasks", () => {
    expect(
      saveReviewedNoteSchema.safeParse({
        originalText: "A note without follow-up actions",
        reviewedSummary: "No action items were identified.",
        projectId: null,
        tasks: [],
      }).success,
    ).toBe(true);
  });

  it("rejects uncertain timing paired with a confirmed date", () => {
    const result = saveReviewedNoteSchema.safeParse({
      originalText: "Maybe next week",
      reviewedSummary: "Review the work next week.",
      projectId: null,
      tasks: [
        {
          title: "Review the work",
          owner: null,
          dueDate: "2026-03-17",
          dueText: "next week",
          dueCertainty: "relative",
          priority: "normal",
          evidenceQuote: null,
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("validates project names and rejects empty task patches", () => {
    expect(projectInputSchema.parse({ name: "  Context  " })).toEqual({ name: "Context" });
    expect(projectInputSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(taskPatchSchema.safeParse({}).success).toBe(false);
  });
});
