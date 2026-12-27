import { NextResponse } from "next/server";
import { taskFilterSchema } from "../../../src/app/contracts";
import { getJohannesburgDate } from "../../../src/dates";
import { getDatabase } from "../../../src/db";
import { listWorkspaceTasks } from "../../../src/db/repository";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const filter = taskFilterSchema.safeParse({
    status: url.searchParams.get("status") ?? "open",
    projectId: url.searchParams.get("projectId") || undefined,
    dueBucket: url.searchParams.get("dueBucket") || undefined,
  });
  if (!filter.success) {
    return NextResponse.json(
      { error: { code: "INVALID_FILTER", message: "One or more task filters are invalid." } },
      { status: 400 },
    );
  }

  try {
    const today = getJohannesburgDate();
    const tasks = listWorkspaceTasks(getDatabase(), filter.data, today);
    return NextResponse.json({ data: { today, tasks } });
  } catch (error) {
    console.error("Could not load workspace tasks.", error);
    return NextResponse.json(
      { error: { code: "TASKS_UNAVAILABLE", message: "Workspace actions are unavailable right now." } },
      { status: 500 },
    );
  }
}
