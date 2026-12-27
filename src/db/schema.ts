import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
);

export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").references(() => projects.id),
    originalText: text("original_text").notNull(),
    reviewedSummary: text("reviewed_summary").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("notes_project_id_idx").on(table.projectId),
  ],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    noteId: text("note_id").references(() => notes.id, {
      onDelete: "restrict",
    }),
    projectId: text("project_id").references(() => projects.id),
    title: text("title").notNull(),
    owner: text("owner"),
    dueDate: text("due_date"),
    dueText: text("due_text"),
    dueCertainty: text("due_certainty", {
      enum: ["explicit", "relative", "unknown"],
    })
      .notNull()
      .default("unknown"),
    priority: text("priority", {
      enum: ["low", "normal", "high"],
    })
      .notNull()
      .default("normal"),
    status: text("status", {
      enum: ["open", "done"],
    })
      .notNull()
      .default("open"),
    evidenceQuote: text("evidence_quote"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    completedAt: integer("completed_at", { mode: "timestamp" }),
  },
  (table) => [
    index("tasks_note_id_idx").on(table.noteId),
    index("tasks_project_id_idx").on(table.projectId),
    index("tasks_status_idx").on(table.status),
    index("tasks_due_date_idx").on(table.dueDate),
  ],
);
