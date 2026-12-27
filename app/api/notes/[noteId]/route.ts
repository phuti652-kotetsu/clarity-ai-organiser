import { NextResponse } from "next/server";
import { idSchema } from "../../../../src/app/contracts";
import { getDatabase } from "../../../../src/db";
import { getSavedNote, getTasksForNote } from "../../../../src/db/repository";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ noteId: string }> },
) {
  const { noteId } = await params;
  if (!idSchema.safeParse(noteId).success) {
    return NextResponse.json(
      { error: { code: "INVALID_NOTE_ID", message: "This note link is invalid." } },
      { status: 400 },
    );
  }

  try {
    const database = getDatabase();
    const note = getSavedNote(database, noteId);
    if (!note) {
      return NextResponse.json(
        { error: { code: "NOTE_NOT_FOUND", message: "This note could not be found." } },
        { status: 404 },
      );
    }
    return NextResponse.json({
      data: { ...note, tasks: getTasksForNote(database, noteId) },
    });
  } catch (error) {
    console.error("Could not load saved note.", error);
    return NextResponse.json(
      { error: { code: "NOTE_UNAVAILABLE", message: "This note could not be loaded right now." } },
      { status: 500 },
    );
  }
}
