import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNull,
  lt,
} from "drizzle-orm";
import type { TaskFilter, TaskPatch } from "../app/contracts";
import type { DatabaseInstance } from "./index";
import { notes, projects, tasks } from "./schema";

type ProjectDatabase = Pick<DatabaseInstance, "select" | "insert">;

export type ApprovedTaskInput = {
  title: string;
  owner?: string | null;
  dueDate?: string | null;
  dueText?: string | null;
  dueCertainty: "explicit" | "relative" | "unknown";
  priority?: "low" | "normal" | "high";
  evidenceQuote?: string | null;
};

export class MissingProjectError extends Error {
  constructor() {
    super("The selected project does not exist.");
    this.name = "MissingProjectError";
  }
}

export function findProjectByName(database: ProjectDatabase, name: string) {
  return database.select().from(projects).where(eq(projects.name, name)).get();
}

export function ensureProject(database: ProjectDatabase, name: string) {
  const existing = findProjectByName(database, name);
  if (existing) return existing;

  const project = { id: randomUUID(), name };
  database.insert(projects).values(project).onConflictDoNothing().run();
  return findProjectByName(database, name)!;
}

export function createProject(database: DatabaseInstance, name: string) {
  const existing = findProjectByName(database, name);
  if (existing) return null;

  const project = { id: randomUUID(), name };
  const created = database
    .insert(projects)
    .values(project)
    .onConflictDoNothing()
    .returning()
    .get();
  return created ?? null;
}

export function listProjects(database: DatabaseInstance) {
  return database.select().from(projects).orderBy(asc(projects.name)).all();
}

export function saveReviewedNote(
  database: DatabaseInstance,
  input: {
    originalText: string;
    reviewedSummary: string;
    projectName?: string | null;
    projectId?: string | null;
    tasks: ApprovedTaskInput[];
  },
) {
  return database.transaction((tx) => {
    const project = input.projectId
      ? tx.select().from(projects).where(eq(projects.id, input.projectId)).get()
      : input.projectName?.trim()
        ? ensureProject(tx as ProjectDatabase, input.projectName.trim())
        : null;
    if (input.projectId && !project) throw new MissingProjectError();

    const note = {
      id: randomUUID(),
      projectId: project?.id ?? null,
      originalText: input.originalText,
      reviewedSummary: input.reviewedSummary,
    };
    tx.insert(notes).values(note).run();

    const savedTasks = input.tasks.map((task) => {
      const record = {
        id: randomUUID(),
        noteId: note.id,
        projectId: project?.id ?? null,
        title: task.title,
        owner: task.owner ?? null,
        dueDate: task.dueDate ?? null,
        dueText: task.dueText ?? null,
        dueCertainty: task.dueCertainty,
        priority: task.priority ?? ("normal" as const),
        status: "open" as const,
        evidenceQuote: task.evidenceQuote ?? null,
      };
      tx.insert(tasks).values(record).run();
      return record;
    });

    return { note, tasks: savedTasks };
  });
}

export function listSavedNotes(database: DatabaseInstance) {
  return database.select().from(notes).orderBy(desc(notes.createdAt)).all();
}

export function listNoteSummaries(database: DatabaseInstance) {
  return database
    .select({
      id: notes.id,
      projectId: notes.projectId,
      originalText: notes.originalText,
      reviewedSummary: notes.reviewedSummary,
      createdAt: notes.createdAt,
      projectName: projects.name,
    })
    .from(notes)
    .leftJoin(projects, eq(notes.projectId, projects.id))
    .orderBy(desc(notes.createdAt))
    .all();
}

export function getSavedNote(database: DatabaseInstance, id: string) {
  const note = database.select().from(notes).where(eq(notes.id, id)).get();
  if (!note) return null;
  const project = note.projectId
    ? database.select().from(projects).where(eq(projects.id, note.projectId)).get()
    : null;
  return { ...note, projectName: project?.name ?? null };
}

export function getSavedTask(database: DatabaseInstance, id: string) {
  return database.select().from(tasks).where(eq(tasks.id, id)).get();
}

export function getTasksForNote(database: DatabaseInstance, noteId: string) {
  return database
    .select()
    .from(tasks)
    .where(eq(tasks.noteId, noteId))
    .orderBy(asc(tasks.createdAt))
    .all();
}

export function listSavedTasks(database: DatabaseInstance) {
  return database.select().from(tasks).orderBy(desc(tasks.createdAt)).all();
}

export function listWorkspaceTasks(
  database: DatabaseInstance,
  filter: TaskFilter,
  today: string,
) {
  const conditions = [];
  if (filter.status !== "all") conditions.push(eq(tasks.status, filter.status));
  if (filter.projectId) conditions.push(eq(tasks.projectId, filter.projectId));
  switch (filter.dueBucket) {
    case "overdue":
      conditions.push(lt(tasks.dueDate, today));
      break;
    case "today":
      conditions.push(eq(tasks.dueDate, today));
      break;
    case "upcoming":
      conditions.push(gt(tasks.dueDate, today));
      break;
    case "no-date":
      conditions.push(isNull(tasks.dueDate));
      break;
  }

  return database
    .select({
      id: tasks.id,
      noteId: tasks.noteId,
      projectId: tasks.projectId,
      title: tasks.title,
      owner: tasks.owner,
      dueDate: tasks.dueDate,
      dueText: tasks.dueText,
      dueCertainty: tasks.dueCertainty,
      priority: tasks.priority,
      status: tasks.status,
      evidenceQuote: tasks.evidenceQuote,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      completedAt: tasks.completedAt,
      projectName: projects.name,
      sourceNoteSummary: notes.reviewedSummary,
    })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(notes, eq(tasks.noteId, notes.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(tasks.dueDate), desc(tasks.createdAt))
    .all();
}

export function updateSavedTask(
  database: DatabaseInstance,
  id: string,
  patch: TaskPatch,
) {
  const now = new Date();
  return database
    .update(tasks)
    .set({
      ...patch,
      updatedAt: now,
      ...(patch.status === "done"
        ? { completedAt: now }
        : patch.status === "open"
          ? { completedAt: null }
          : {}),
    })
    .where(eq(tasks.id, id))
    .returning()
    .get();
}

export function deleteSavedTask(database: DatabaseInstance, id: string) {
  return database.delete(tasks).where(eq(tasks.id, id)).returning().get();
}
