import { NextResponse } from "next/server";
import { projectInputSchema } from "../../../src/app/contracts";
import { readBoundedJson } from "../../../src/server/request";
import { createProject, listProjects } from "../../../src/db/repository";
import { getDatabase } from "../../../src/db";

export async function GET() {
  try {
    return NextResponse.json({ data: listProjects(getDatabase()) });
  } catch (error) {
    console.error("Could not list projects.", error);
    return NextResponse.json(
      { error: { code: "PROJECTS_UNAVAILABLE", message: "Projects are unavailable right now." } },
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

  const input = projectInputSchema.safeParse(body.value);
  if (!input.success) {
    return NextResponse.json(
      { error: { code: "INVALID_PROJECT", message: "Enter a project name up to 60 characters." } },
      { status: 400 },
    );
  }

  try {
    const project = createProject(getDatabase(), input.data.name);
    if (!project) {
      return NextResponse.json(
        { error: { code: "PROJECT_EXISTS", message: "A project with that name already exists." } },
        { status: 409 },
      );
    }
    return NextResponse.json({ data: project }, { status: 201 });
  } catch (error) {
    console.error("Could not create project.", error);
    return NextResponse.json(
      { error: { code: "PROJECT_CREATE_FAILED", message: "The project could not be created." } },
      { status: 500 },
    );
  }
}
