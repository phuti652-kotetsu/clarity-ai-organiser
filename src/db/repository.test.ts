import { beforeEach, describe, expect, it, vi } from "vitest";
import { unlinkSync } from "node:fs";
vi.mock("server-only", () => ({}));

import { createDatabase, type DatabaseInstance } from "./index";
import {
  createProject,
  deleteSavedTask,
  getSavedNote,
  getSavedTask,
  getTasksForNote,
  listSavedNotes,
  listSavedTasks,
  listWorkspaceTasks,
  saveReviewedNote,
  updateSavedTask,
} from "./repository";

function migrateTestDatabase(database: DatabaseInstance) {
  database.$client.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE notes (
      id TEXT PRIMARY KEY,
      project_id TEXT REFERENCES projects(id),
      original_text TEXT NOT NULL,
      reviewed_summary TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE tasks (
      id TEXT PRIMARY KEY,
      note_id TEXT REFERENCES notes(id) ON DELETE RESTRICT,
      project_id TEXT REFERENCES projects(id),
      title TEXT NOT NULL,
      owner TEXT,
      due_date TEXT,
      due_text TEXT,
      due_certainty TEXT NOT NULL DEFAULT 'unknown',
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'open',
      evidence_quote TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
      completed_at INTEGER
    );
  `);
}

describe("SQLite persistence", () => {
  let database: DatabaseInstance;

  beforeEach(() => {
    database = createDatabase(":memory:");
    migrateTestDatabase(database);
  });

  it("saves a reviewed note and approved tasks transactionally", () => {
    const saved = saveReviewedNote(database, {
      originalText: "Phuti will finish tests by 7 January 2027.",
      reviewedSummary: "Phuti has a testing task.",
      projectName: "Context",
      tasks: [
        {
          title: "Finish login error tests",
          owner: "Phuti",
          dueDate: "2027-01-07",
          dueText: "by 7 January 2027",
          dueCertainty: "explicit",
          evidenceQuote: "Phuti will finish the login error tests by 7 January 2027.",
        },
      ],
    });

    expect(saved.note.originalText).toBe("Phuti will finish tests by 7 January 2027.");
    expect(listSavedNotes(database)).toHaveLength(1);
    expect(listSavedTasks(database)).toHaveLength(1);
  });

  it("keeps missing owner and relative date as unconfirmed values", () => {
    saveReviewedNote(database, {
      originalText: "Maybe revisit the search experience next week.",
      reviewedSummary: "The search experience may need attention.",
      tasks: [
        {
          title: "Revisit the search experience",
          owner: null,
          dueDate: null,
          dueText: "next week",
          dueCertainty: "relative",
        },
      ],
    });

    const savedTask = listSavedTasks(database)[0];
    expect(savedTask.owner).toBeNull();
    expect(savedTask.dueDate).toBeNull();
    expect(savedTask.dueText).toBe("next week");
  });

  it("saves a note with no actions and preserves its project association", () => {
    const project = createProject(database, "Context");
    const saved = saveReviewedNote(database, {
      originalText: "A note without actions",
      reviewedSummary: "Nothing to follow up.",
      projectId: project?.id,
      tasks: [],
    });

    expect(saved.tasks).toEqual([]);
    expect(getSavedNote(database, saved.note.id)?.projectId).toBe(project?.id);
    expect(listSavedTasks(database)).toHaveLength(0);
  });

  it("rolls back the note when an action insert fails", () => {
    expect(() =>
      saveReviewedNote(database, {
        originalText: "A reviewed note",
        reviewedSummary: "A short summary",
        tasks: [{ title: null } as never],
      }),
    ).toThrow();
    expect(listSavedNotes(database)).toHaveLength(0);
    expect(listSavedTasks(database)).toHaveLength(0);
  });

  it("filters tasks by project and date while preserving their source note", () => {
    const saved = saveReviewedNote(database, {
      originalText: "Prepare the demo by 2026-03-16.",
      reviewedSummary: "Prepare a demo.",
      projectName: "Context",
      tasks: [
        {
          title: "Prepare the demo",
          owner: null,
          dueDate: "2026-03-16",
          dueText: "2026-03-16",
          dueCertainty: "explicit",
        },
      ],
    });
    const note = getSavedNote(database, saved.note.id);
    const tasks = getTasksForNote(database, saved.note.id);
    const todayTasks = listWorkspaceTasks(
      database,
      { status: "open", projectId: saved.note.projectId ?? undefined, dueBucket: "today" },
      "2026-03-16",
    );

    expect(note?.reviewedSummary).toBe("Prepare a demo.");
    expect(tasks).toHaveLength(1);
    expect(tasks[0].noteId).toBe(saved.note.id);
    expect(todayTasks.map((task) => task.id)).toEqual([tasks[0].id]);
    expect(listWorkspaceTasks(database, { status: "open", dueBucket: "overdue" }, "2026-03-16")).toEqual([]);
  });

  it("edits, completes, reopens, and deletes a task", () => {
    const saved = saveReviewedNote(database, {
      originalText: "Write the report.",
      reviewedSummary: "A report needs writing.",
      tasks: [{ title: "Write the report", dueCertainty: "unknown" }],
    });
    const taskId = saved.tasks[0].id;

    updateSavedTask(database, taskId, {
      title: "Review the report",
      owner: "Phuti",
      priority: "high",
      status: "done",
    });
    const completed = getSavedTask(database, taskId);
    expect(completed).toMatchObject({
      title: "Review the report",
      owner: "Phuti",
      priority: "high",
      status: "done",
    });
    expect(completed?.completedAt).not.toBeNull();

    updateSavedTask(database, taskId, { status: "open" });
    expect(getSavedTask(database, taskId)).toMatchObject({
      status: "open",
      completedAt: null,
    });
    expect(deleteSavedTask(database, taskId)?.id).toBe(taskId);
    expect(getSavedTask(database, taskId)).toBeUndefined();
  });

  it("can reopen the same database file after a connection restart", () => {
    const path = ".data/test-persistence.sqlite";
    const first = createDatabase(path);
    migrateTestDatabase(first);
    saveReviewedNote(first, {
      originalText: "Persistent note",
      reviewedSummary: "A persistent summary",
      tasks: [],
    });
    first.$client.close();

    const reopened = createDatabase(path);
    expect(listSavedNotes(reopened)).toHaveLength(1);
    reopened.$client.close();
    unlinkSync(path);
  });
});
