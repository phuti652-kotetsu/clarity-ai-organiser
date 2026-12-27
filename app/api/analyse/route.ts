import { NextResponse } from "next/server";
import { analyseRequestSchema } from "../../../src/ai/contracts";
import { toPublicAnalysisError } from "../../../src/ai/errors";
import { GeminiExtractionProvider } from "../../../src/ai/provider";
import { analyseNote } from "../../../src/ai/service";
import { readBoundedJson } from "../../../src/server/request";

export const maxDuration = 35;

export async function POST(request: Request) {
  let parsedBody: Awaited<ReturnType<typeof readBoundedJson>>;
  try {
    parsedBody = await readBoundedJson(request);
  } catch {
    parsedBody = { ok: false, tooLarge: false };
  }
  if (!parsedBody.ok) {
    return NextResponse.json(
      {
        error: {
          code: parsedBody.tooLarge ? "REQUEST_TOO_LARGE" : "INVALID_REQUEST",
          message: parsedBody.tooLarge
            ? "Request body exceeds the allowed size."
            : "Request body must be valid JSON.",
        },
      },
      { status: parsedBody.tooLarge ? 413 : 400 },
    );
  }

  const input = analyseRequestSchema.safeParse(parsedBody.value);
  if (!input.success) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_REQUEST",
          message: "Provide a note containing 1 to 12,000 characters.",
        },
      },
      { status: 400 },
    );
  }

  try {
    const result = await analyseNote(
      new GeminiExtractionProvider(),
      input.data.note,
      getJohannesburgDate(),
      request.signal,
    );
    return NextResponse.json({ data: result });
  } catch (error) {
    const publicError = toPublicAnalysisError(error);
    const headers = publicError.retryAfterSeconds
      ? { "Retry-After": String(publicError.retryAfterSeconds) }
      : undefined;
    return NextResponse.json(
      { error: { code: publicError.code, message: publicError.message } },
      { status: publicError.status, headers },
    );
  }
}

function getJohannesburgDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}
