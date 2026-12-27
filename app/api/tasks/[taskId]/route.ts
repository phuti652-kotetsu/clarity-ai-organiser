import { NextResponse } from "next/server";
import {
  idSchema,
  reviewedTaskSchema,
  taskPatchSchema,
} from "../../../../src/app/contracts";
import { getDatabase } from "../../../../src/db";
import {
  deleteSavedTask,
  getSavedTask,
  updateSavedTask,
} from "../../../../src/db/repository";
import { readBoundedJson } from "../../../../src/server/request";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ taskId: string }> },
) {
  const { taskId } = await params;
  if (!idSchema.safeParse(taskId).success) {
    return NextResponse.json(
      { error: { code: "INVALID_TASK_ID", message: "This task link is invalid." } },
      { status: 400 },
    );
  }

  const body = await readBoundedJson(request);
  if (!body.ok) {
    return NextResponse.json(
      { error: { code: "INVALID_REQUEST", message: "Request body must be valid JSON." } },
      { status: body.tooLarge ? 413 : 400 },
    );
  }
  const patch = taskPatchSchema.safeParse(body.value);
  if (!patch.success) {
    return NextResponse.json(
      { error: { code: "INVALID_TASK", message: patch.error.issues[0]?.message ?? "Task details are invalid." } },
      { status: 400 },
    );
  }

  try {
    const database = getDatabase();
    const current = getSavedTask(database, taskId);
    if (!current) {
      return NextResponse.json(
        { error: { code: "TASK_NOT_FOUND", message: "This task could not be found." } },
        { status: 404 },
      );
    }

    const candidate = reviewedTaskSchema.safeParse({
      title: patch.data.title ?? current.title,
      owner: patch.data.owner === undefined ? current.owner : patch.data.owner,
      dueDate: patch.data.dueDate === undefined ? current.dueDate : patch.data.dueDate,
      dueText: patch.data.dueText === undefined ? current.dueText : patch.data.dueText,
      dueCertainty: patch.data.dueCertainty ?? current.dueCertainty,
      priority: patch.data.priority ?? current.priority,
      evidenceQuote: current.evidenceQuote,
    });
    if (!candidate.success) {
      return NextResponse.json(
        { error: { code: "INVALID_TASK", message: candidate.error.issues[0]?.message ?? "Task dates are inconsistent." } },
        { status: 400 },
      );
    }

    const updated = updateSavedTask(database, taskId, patch.data);
    return NextResponse.json({ data: updated });
  } catch (error) {
    console.error("Could not update task.", error);
    return NextResponse.json(
      { error: { code: "TASK_UPDATE_FAILED", message: "The action could not be updated." } },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ taskId: string }> },
) {
  const { taskId } = await params;
  if (!idSchema.safeParse(taskId).success) {
    return NextResponse.json(
      { error: { code: "INVALID_TASK_ID", message: "This task link is invalid." } },
      { status: 400 },
    );
  }
  try {
    const deleted = deleteSavedTask(getDatabase(), taskId);
    if (!deleted) {
      return NextResponse.json(
        { error: { code: "TASK_NOT_FOUND", message: "This task could not be found." } },
        { status: 404 },
      );
    }
    return NextResponse.json({ data: { id: deleted.id } });
  } catch (error) {
    console.error("Could not delete task.", error);
    return NextResponse.json(
      { error: { code: "TASK_DELETE_FAILED", message: "The action could not be deleted." } },
      { status: 500 },
    );
  }
}
