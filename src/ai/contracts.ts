import { z } from "zod";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isoDateSchema = z
  .string()
  .regex(ISO_DATE_PATTERN, "Date must use YYYY-MM-DD format")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
  }, "Date must be a real calendar date");

function dateFromExplicitText(text: string) {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const months = new Map([
    ["jan", "01"], ["january", "01"], ["feb", "02"], ["february", "02"],
    ["mar", "03"], ["march", "03"], ["apr", "04"], ["april", "04"],
    ["may", "05"], ["jun", "06"], ["june", "06"], ["jul", "07"],
    ["july", "07"], ["aug", "08"], ["august", "08"], ["sep", "09"],
    ["sept", "09"], ["september", "09"], ["oct", "10"], ["october", "10"],
    ["nov", "11"], ["november", "11"], ["dec", "12"], ["december", "12"],
  ]);
  const dayMonth = text.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?[\s,-]+([a-z]+)\.?[\s,-]+(\d{4})\b/i,
  );
  const monthDay = text.match(
    /\b([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i,
  );

  let year: string | undefined;
  let month: string | undefined;
  let day: string | undefined;
  if (dayMonth) {
    [, day, month] = dayMonth;
    year = dayMonth[3];
  } else if (monthDay) {
    month = monthDay[1];
    day = monthDay[2];
    year = monthDay[3];
  }
  const normalizedMonth = month ? months.get(month.toLowerCase()) : undefined;
  if (!year || !normalizedMonth || !day) return undefined;
  return `${year}-${normalizedMonth}-${day.padStart(2, "0")}`;
}

export const analyseRequestSchema = z
  .object({
    note: z
      .string()
      .max(12_000)
      .refine((value) => value.trim().length > 0),
  })
  .strict();

export const extractionDraftSchema = z
  .object({
    summary: z.string().trim().min(1).max(500),
    actions: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(160),
            owner: z.string().trim().min(1).max(80).nullable(),
            dueDate: isoDateSchema.nullable(),
            dueText: z.string().trim().min(1).max(100).nullable(),
            dueCertainty: z.enum(["explicit", "relative", "unknown"]),
            evidenceQuote: z.string().trim().min(1).max(500),
          })
          .strict()
          .superRefine((action, context) => {
            if (action.dueCertainty === "unknown" && (action.dueDate || action.dueText)) {
              context.addIssue({
                code: "custom",
                message: "Unknown timing cannot contain a date or timing expression",
              });
            }
            if (action.dueCertainty === "relative" && action.dueDate) {
              context.addIssue({
                code: "custom",
                message: "Relative dates must remain unnormalised and unconfirmed",
              });
            }
            if (action.dueCertainty === "explicit" && (!action.dueDate || !action.dueText)) {
              context.addIssue({
                code: "custom",
                message: "Explicit timing requires both a date and its source expression",
              });
            }
            if (
              action.dueCertainty === "explicit" &&
              action.dueDate &&
              action.dueText &&
              dateFromExplicitText(action.dueText) !== action.dueDate
            ) {
              context.addIssue({
                code: "custom",
                message: "Normalised date must match an unambiguous date in the source expression",
              });
            }
            if (action.dueCertainty === "relative" && !action.dueText) {
              context.addIssue({
                code: "custom",
                message: "Relative timing must preserve its source expression",
              });
            }
          }),
      )
      .max(12),
  })
  .strict();

export type AnalyseRequest = z.infer<typeof analyseRequestSchema>;
export type ExtractionDraft = z.infer<typeof extractionDraftSchema>;
export type ExtractedAction = ExtractionDraft["actions"][number];

export class InvalidModelOutputError extends Error {
  constructor() {
    super("The model response did not match the extraction contract.");
    this.name = "InvalidModelOutputError";
  }
}

export function parseModelDraft(raw: string, sourceNote: string): ExtractionDraft {
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    throw new InvalidModelOutputError();
  }

  const parsed = extractionDraftSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new InvalidModelOutputError();
  }

  const source = sourceNote.toLowerCase();
  for (const action of parsed.data.actions) {
    if (!source.includes(action.evidenceQuote.toLowerCase())) {
      throw new InvalidModelOutputError();
    }
    if (action.owner && !source.includes(action.owner.toLowerCase())) {
      throw new InvalidModelOutputError();
    }
    if (action.dueText && !source.includes(action.dueText.toLowerCase())) {
      throw new InvalidModelOutputError();
    }
  }

  return parsed.data;
}

export const geminiResponseSchema = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    actions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          owner: { type: "STRING", nullable: true },
          dueDate: { type: "STRING", nullable: true },
          dueText: { type: "STRING", nullable: true },
          dueCertainty: {
            type: "STRING",
            enum: ["explicit", "relative", "unknown"],
          },
          evidenceQuote: { type: "STRING" },
        },
        required: ["title", "owner", "dueDate", "dueText", "dueCertainty", "evidenceQuote"],
      },
    },
  },
  required: ["summary", "actions"],
} as const;
