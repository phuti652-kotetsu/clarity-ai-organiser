import { NextResponse } from "next/server";
import { saveReviewedNoteSchema } from "../../../src/app/contracts";
import { getDatabase } from "../../../src/db";
import { MissingProjectError, listNoteSummaries, saveReviewedNote } from "../../../src/db/repository";
import { readBoundedJson } from "../../../src/server/request";

export async function GET() {
  try {
    return NextResponse.json({ data: listNoteSummaries(getDatabase()) });
  } catch (error) {
    console.error("Could not list notes.", error);
    return NextResponse.json(
      { error: { code: "NOTES_UNAVAILABLE", message: "Saved notes are unavailable right now." } },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const body = await readBoundedJson(request);
  if (!body.ok) {
    return NextResponse.json(
      {
        error: {
          code: body.tooLarge ? "REQUEST_TOO_LARGE" : "INVALID_REQUEST",
          message: body.tooLarge
            ? "Request body exceeds the allowed size."
            : "Request body must be valid JSON.",
        },
      },
      { status: body.tooLarge ? 413 : 400 },
    );
  }

  const input = saveReviewedNoteSchema.safeParse(body.value);
  if (!input.success) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_REVIEW",
          message: input.error.issues[0]?.message ?? "Review the note and action details.",
        },
      },
      { status: 400 },
    );
  }

  try {
    const saved = saveReviewedNote(getDatabase(), input.data);
    return NextResponse.json({ data: saved }, { status: 201 });
  } catch (error) {
    if (error instanceof MissingProjectError) {
      return NextResponse.json(
        { error: { code: "PROJECT_NOT_FOUND", message: "The selected project no longer exists." } },
        { status: 404 },
      );
    }
    console.error("Could not save reviewed note.", error);
    return NextResponse.json(
      { error: { code: "SAVE_FAILED", message: "The note could not be saved. No changes were kept." } },
      { status: 500 },
    );
  }
}
