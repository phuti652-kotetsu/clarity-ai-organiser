import { z } from "zod";

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a real calendar date");

const ownerSchema = z.string().trim().min(1).max(80).nullable();
const dueTextSchema = z.string().trim().min(1).max(100).nullable();

export const projectInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a project name").max(60),
  })
  .strict();

export const reviewedTaskSchema = z
  .object({
    title: z.string().trim().min(1, "Task title is required").max(160),
    owner: ownerSchema,
    dueDate: dateOnlySchema.nullable(),
    dueText: dueTextSchema,
    dueCertainty: z.enum(["explicit", "relative", "unknown"]),
    priority: z.enum(["low", "normal", "high"]).default("normal"),
    evidenceQuote: z.string().trim().max(500).nullable(),
  })
  .strict()
  .superRefine((task, context) => {
    if (task.dueCertainty === "explicit" && (!task.dueDate || !task.dueText)) {
      context.addIssue({
        code: "custom",
        message: "Confirmed dates need a date and its source wording",
      });
    }
    if (task.dueCertainty === "relative" && (!task.dueText || task.dueDate)) {
      context.addIssue({
        code: "custom",
        message: "Uncertain timing must be preserved without a calendar date",
      });
    }
    if (task.dueCertainty === "unknown" && (task.dueDate || task.dueText)) {
      context.addIssue({
        code: "custom",
        message: "Unspecified timing cannot contain a date",
      });
    }
  });

export const saveReviewedNoteSchema = z
  .object({
    originalText: z.string().min(1).max(12_000).refine(
      (value) => value.trim().length > 0,
      "Original note cannot be blank",
    ),
    reviewedSummary: z.string().trim().min(1).max(500),
    projectId: z.string().uuid().nullable(),
    tasks: z.array(reviewedTaskSchema).max(24),
  })
  .strict();

export const taskPatchSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    owner: ownerSchema.optional(),
    dueDate: dateOnlySchema.nullable().optional(),
    dueText: dueTextSchema.optional(),
    dueCertainty: z.enum(["explicit", "relative", "unknown"]).optional(),
    priority: z.enum(["low", "normal", "high"]).optional(),
    status: z.enum(["open", "done"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one task field");

export const taskFilterSchema = z
  .object({
    status: z.enum(["open", "done", "all"]).default("open"),
    projectId: z.string().uuid().optional(),
    dueBucket: z.enum(["overdue", "today", "upcoming", "no-date"]).optional(),
  })
  .strict();

export const idSchema = z.string().uuid();

export type ReviewedTask = z.infer<typeof reviewedTaskSchema>;
export type SaveReviewedNoteInput = z.infer<typeof saveReviewedNoteSchema>;
export type TaskPatch = z.infer<typeof taskPatchSchema>;
export type TaskFilter = z.infer<typeof taskFilterSchema>;
