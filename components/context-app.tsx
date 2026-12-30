"use client";

import Image from "next/image";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Circle,
  CircleCheck,
  FileText,
  ListChecks,
  LoaderCircle,
  NotebookPen,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  extractionDraftSchema,
  type ExtractionDraft,
} from "../src/ai/contracts";
import {
  formatDateOnly,
  formatTimestampInJohannesburg,
  getDueBucket,
  type DueBucket,
} from "../src/dates";

type Area = "workspace" | "capture" | "notes";
type Priority = "low" | "normal" | "high";
type Status = "open" | "done";
type Project = { id: string; name: string };
type ActionDraft = Omit<ExtractionDraft["actions"][number], "evidenceQuote"> & {
  id: string;
  priority: Priority;
  evidenceQuote: string | null;
};
type Task = {
  id: string;
  noteId: string | null;
  projectId: string | null;
  title: string;
  owner: string | null;
  dueDate: string | null;
  dueText: string | null;
  dueCertainty: "explicit" | "relative" | "unknown";
  priority: Priority;
  status: Status;
  evidenceQuote: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  projectName: string | null;
  sourceNoteSummary: string | null;
};
type NoteSummary = {
  id: string;
  projectId: string | null;
  originalText: string;
  reviewedSummary: string;
  createdAt: string;
  projectName: string | null;
};
type NoteDetail = NoteSummary & { tasks: Task[] };
type TaskQuery = {
  status: "open" | "done" | "all";
  projectId: string;
  dueBucket: string;
};
type ApiError = { error?: { code?: string; message?: string } };
const ANALYSIS_REQUEST_TIMEOUT_MS = 30_000;
const ANALYSIS_TIMEOUT_MESSAGE = "Analysis timed out. Please try again.";

async function requestData<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  let payload: { data?: T } & ApiError;
  try {
    payload = (await response.json()) as { data?: T } & ApiError;
  } catch {
    throw new Error(
      "The server returned an unreadable response. Please try again.",
    );
  }
  if (!response.ok) {
    throw new Error(
      payload.error?.message ?? "The request could not be completed.",
    );
  }
  return payload.data as T;
}

function messageOf(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function isAnalysisTimeout(reason: unknown) {
  return reason instanceof DOMException && reason.name === "TimeoutError";
}

function getErrorMessage(error: unknown) {
  return messageOf(error);
}

function emptyAction(): ActionDraft {
  return {
    id: crypto.randomUUID(),
    title: "",
    owner: null,
    dueDate: null,
    dueText: null,
    dueCertainty: "unknown",
    evidenceQuote: null,
    priority: "normal",
  };
}

const dueFilters: Array<{ value: DueBucket | ""; label: string }> = [
  { value: "", label: "Any due date" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "no-date", label: "No due date" },
];

export default function ContextApp() {
  const [area, setArea] = useState<Area>("workspace");
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [selectedNote, setSelectedNote] = useState<NoteDetail | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [today, setToday] = useState("");
  const [taskQuery, setTaskQuery] = useState<TaskQuery>({
    status: "open",
    projectId: "",
    dueBucket: "",
  });
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState("");
  const [highlightedTaskId, setHighlightedTaskId] = useState("");
  const [taskRevision, setTaskRevision] = useState(0);

  const refreshTasks = useCallback(async () => {
    setWorkspaceError("");
    setWorkspaceLoading(true);
    const query = new URLSearchParams({ status: taskQuery.status });
    if (taskQuery.projectId) query.set("projectId", taskQuery.projectId);
    if (taskQuery.dueBucket) query.set("dueBucket", taskQuery.dueBucket);
    try {
      const data = await requestData<{ today: string; tasks: Task[] }>(
        `/api/tasks?${query.toString()}`,
      );
      setTasks(data.tasks);
      setToday(data.today);
    } catch (error) {
      setWorkspaceError(getErrorMessage(error));
    } finally {
      setWorkspaceLoading(false);
    }
  }, [taskQuery]);

  useEffect(() => {
    let active = true;
    void requestData<Project[]>("/api/projects")
      .then((data) => {
        if (active) setProjects(data);
      })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(getErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ status: taskQuery.status });
    if (taskQuery.projectId) query.set("projectId", taskQuery.projectId);
    if (taskQuery.dueBucket) query.set("dueBucket", taskQuery.dueBucket);
    void requestData<{ today: string; tasks: Task[] }>(
      `/api/tasks?${query.toString()}`,
    )
      .then((data) => {
        if (!active) return;
        setTasks(data.tasks);
        setToday(data.today);
      })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setWorkspaceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [taskQuery, taskRevision]);

  useEffect(() => {
    if (!highlightedTaskId || area !== "workspace") return;
    const element = document.getElementById(`task-${highlightedTaskId}`);
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => setHighlightedTaskId(""), 3000);
    return () => window.clearTimeout(timer);
  }, [area, highlightedTaskId, tasks]);

  useEffect(() => {
    if (area !== "notes") return;
    let active = true;
    void requestData<NoteSummary[]>("/api/notes")
      .then((data) => {
        if (active) setNotes(data);
      })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(getErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [area]);

  useEffect(() => {
    if (area !== "notes" || !selectedNoteId) return;
    let active = true;
    void requestData<NoteDetail>(`/api/notes/${selectedNoteId}`)
      .then((data) => {
        if (active) setSelectedNote(data);
      })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(getErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [area, selectedNoteId]);

  const openSourceNote = (noteId: string | null) => {
    if (!noteId) return;
    setSelectedNoteId(noteId);
    setArea("notes");
    setWorkspaceError("");
  };

  const focusTask = (taskId: string) => {
    setWorkspaceLoading(true);
    setTaskQuery((current) => ({
      ...current,
      status: "all",
      projectId: "",
      dueBucket: "",
    }));
    setHighlightedTaskId(taskId);
    setArea("workspace");
  };

  const saveTaskChanges = async (
    id: string,
    patch: Record<string, unknown>,
  ) => {
    await requestData<Task>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await refreshTasks();
  };

  const deleteTask = async (task: Task) => {
    if (!window.confirm(`Delete “${task.title}”? This cannot be undone.`))
      return;
    try {
      await requestData(`/api/tasks/${task.id}`, { method: "DELETE" });
      await refreshTasks();
    } catch (error) {
      setWorkspaceError(getErrorMessage(error));
    }
  };

  const navItems: Array<{
    area: Area;
    label: string;
    icon: typeof ListChecks;
  }> = [
    { area: "workspace", label: "Workspace", icon: ListChecks },
    { area: "capture", label: "Capture", icon: NotebookPen },
    { area: "notes", label: "Notes", icon: FileText },
  ];

  return (
    <div className="min-h-screen bg-[#f7f8f6] text-[#202622]">
      <header className="border-b border-[#e4e8e4] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div className="flex w-fit items-center">
            <button
              type="button"
              aria-label="Clarity home"
              className="flex items-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#426c55]"
              onClick={() => setArea("workspace")}
            >
              <Image
                src="/clarity-logo.svg"
                alt=""
                width={160}
                height={58}
                priority
                className="h-14 w-auto"
              />
            </button>
          </div>
          <nav
            aria-label="Primary navigation"
            className="flex gap-1"
            role="navigation"
          >
            {navItems.map(({ area: target, label, icon: Icon }) => (
              <button
                key={target}
                type="button"
                aria-current={area === target ? "page" : undefined}
                onClick={() => {
                  setArea(target);
                  setWorkspaceError("");
                }}
                className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55] sm:flex-none ${
                  area === target
                    ? "bg-[#edf3ee] text-[#294c35]"
                    : "text-[#657069] hover:bg-[#f4f6f4] hover:text-[#202622]"
                }`}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
          <div className="hidden min-w-24 justify-end sm:flex">
            <span className="text-xs text-[#77817a]">Personal workspace</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-7 sm:py-10">
        {workspaceError && (
          <div
            className="mb-6 flex items-start justify-between gap-4 rounded-md border border-[#e9c7c1] bg-[#fff9f7] px-4 py-3 text-sm text-[#8a3329]"
            role="alert"
          >
            <p>{workspaceError}</p>
            <button
              type="button"
              onClick={() => setWorkspaceError("")}
              aria-label="Dismiss error"
              className="rounded p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8a3329]"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {area === "workspace" && (
          <Workspace
            projects={projects}
            tasks={tasks}
            today={today}
            loading={workspaceLoading}
            query={taskQuery}
            onQueryChange={(query) => {
              setWorkspaceLoading(true);
              setTaskQuery(query);
            }}
            onTaskSave={saveTaskChanges}
            onTaskDelete={(task) => void deleteTask(task)}
            onOpenNote={openSourceNote}
            onCapture={() => setArea("capture")}
            highlightedTaskId={highlightedTaskId}
          />
        )}
        {area === "capture" && (
          <Capture
            projects={projects}
            onProjectsChange={(project) => {
              setProjects((current) =>
                [...current, project].sort((a, b) =>
                  a.name.localeCompare(b.name),
                ),
              );
            }}
            onSaved={() => {
              setTaskQuery((current) => ({
                ...current,
                status: "open",
                projectId: "",
                dueBucket: "",
              }));
              setWorkspaceLoading(true);
              setTaskRevision((revision) => revision + 1);
              setArea("workspace");
            }}
          />
        )}
        {area === "notes" && (
          <Notes
            notes={notes}
            selectedNote={
              selectedNote?.id === selectedNoteId ? selectedNote : null
            }
            selectedNoteId={selectedNoteId}
            onSelect={(id) => {
              setSelectedNoteId(id);
              setWorkspaceError("");
            }}
            onOpenTask={focusTask}
          />
        )}
      </main>
    </div>
  );
}

function Workspace({
  projects,
  tasks,
  today,
  loading,
  query,
  onQueryChange,
  onTaskSave,
  onTaskDelete,
  onOpenNote,
  onCapture,
  highlightedTaskId,
}: {
  projects: Project[];
  tasks: Task[];
  today: string;
  loading: boolean;
  query: TaskQuery;
  onQueryChange: (query: TaskQuery) => void;
  onTaskSave: (id: string, patch: Record<string, unknown>) => Promise<void>;
  onTaskDelete: (task: Task) => void;
  onOpenNote: (noteId: string | null) => void;
  onCapture: () => void;
  highlightedTaskId: string;
}) {
  const sections = useMemo(() => {
    const buckets: Array<{ value: DueBucket; title: string }> = [
      { value: "overdue", title: "Overdue" },
      { value: "today", title: "Today" },
      { value: "upcoming", title: "Upcoming" },
      { value: "no-date", title: "No due date" },
    ];
    return buckets
      .map((bucket) => ({
        ...bucket,
        tasks: tasks.filter(
          (task) => getDueBucket(task.dueDate, today) === bucket.value,
        ),
      }))
      .filter((bucket) => bucket.tasks.length > 0);
  }, [tasks, today]);

  return (
    <section aria-labelledby="workspace-title">
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#6d796f]">
            Your work
          </p>
          <h1
            id="workspace-title"
            className="text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            Workspace
          </h1>
          <p className="mt-1 text-sm text-[#68736b]">
            {query.status === "done"
              ? "Completed actions"
              : "List of open actions"}{" "}
            with their project, due date, and source note.
          </p>
        </div>
        <button
          type="button"
          onClick={onCapture}
          className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-md bg-[#315940] px-4 text-sm font-medium text-white hover:bg-[#264832] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315940] sm:self-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          Capture a note
        </button>
      </div>

      <div className="mb-5 flex flex-col gap-3 border-b border-[#e1e6e1] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit rounded-md border border-[#dce2dc] bg-white p-1">
          {(["open", "done"] as const).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={query.status === status}
              onClick={() => onQueryChange({ ...query, status })}
              className={`min-h-9 rounded px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55] ${
                query.status === status
                  ? "bg-[#edf3ee] text-[#294c35]"
                  : "text-[#657069] hover:bg-[#f4f6f4]"
              }`}
            >
              {status === "open" ? "Open" : "Completed"}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="project-filter">
            Filter tasks by project
          </label>
          <select
            id="project-filter"
            value={query.projectId}
            onChange={(event) =>
              onQueryChange({ ...query, projectId: event.target.value })
            }
            className="min-h-10 rounded-md border border-[#dce2dc] bg-white px-3 text-sm text-[#303a33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
          >
            <option value="">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="due-filter">
            Filter tasks by due date
          </label>
          <select
            id="due-filter"
            value={query.dueBucket}
            onChange={(event) =>
              onQueryChange({ ...query, dueBucket: event.target.value })
            }
            className="min-h-10 rounded-md border border-[#dce2dc] bg-white px-3 text-sm text-[#303a33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
          >
            {dueFilters.map((filter) => (
              <option key={filter.value} value={filter.value}>
                {filter.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <p
          className="flex items-center gap-2 py-12 text-sm text-[#68736b]"
          role="status"
        >
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Loading actions…
        </p>
      ) : tasks.length === 0 ? (
        <div className="border-y border-[#e1e6e1] py-12">
          <h2 className="text-base font-medium">
            {query.status === "done"
              ? "No completed actions"
              : "No actions match these filters"}
          </h2>
          <p className="mt-1 max-w-md text-sm text-[#68736b]">
            Captured actions will appear here with their project, due date, and
            source note.
          </p>
          {query.status === "open" && (
            <button
              type="button"
              onClick={onCapture}
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-md border border-[#cbd6cc] bg-white px-3 text-sm font-medium text-[#315940] hover:bg-[#f5f8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
            >
              <Plus className="size-4" aria-hidden="true" />
              Capture your first note
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[#e1e6e1]">
          {sections.map((section) => (
            <section
              key={section.value}
              aria-labelledby={`bucket-${section.value}`}
              className="py-5"
            >
              <div className="mb-3 flex items-baseline justify-between">
                <h2
                  id={`bucket-${section.value}`}
                  className="text-sm font-semibold text-[#4f5c52]"
                >
                  {query.status === "done" ? "Completed" : section.title}
                </h2>
                <span className="text-xs tabular-nums text-[#7b857d]">
                  {section.tasks.length}
                </span>
              </div>
              <ul className="divide-y divide-[#edf0ed]">
                {section.tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    highlighted={task.id === highlightedTaskId}
                    onSave={onTaskSave}
                    onDelete={onTaskDelete}
                    onOpenNote={onOpenNote}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

function TaskRow({
  task,
  highlighted,
  onSave,
  onDelete,
  onOpenNote,
}: {
  task: Task;
  highlighted: boolean;
  onSave: (id: string, patch: Record<string, unknown>) => Promise<void>;
  onDelete: (task: Task) => void;
  onOpenNote: (noteId: string | null) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dateLabel = task.dueDate
    ? formatDateOnly(task.dueDate)
    : task.dueText
      ? `${task.dueText}${task.dueCertainty === "relative" ? " · date not confirmed" : ""}`
      : "No due date";

  const toggleStatus = async () => {
    setSaving(true);
    setError("");
    try {
      await onSave(task.id, {
        status: task.status === "open" ? "done" : "open",
      });
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <li
      id={`task-${task.id}`}
      className={`py-4 transition-colors ${highlighted ? "rounded-md bg-[#edf3ee] px-3" : ""}`}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => void toggleStatus()}
          aria-label={
            task.status === "open"
              ? `Mark ${task.title} complete`
              : `Reopen ${task.title}`
          }
          className="mt-0.5 rounded-full text-[#718078] hover:text-[#315940] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55] disabled:opacity-50"
        >
          {task.status === "open" ? (
            <Circle className="size-5" aria-hidden="true" />
          ) : (
            <CircleCheck className="size-5 text-[#427653]" aria-hidden="true" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3
                className={`font-medium leading-6 ${task.status === "done" ? "text-[#707a73] line-through" : "text-[#27312a]"}`}
              >
                {task.title}
              </h3>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#68736b]">
                {task.owner ? (
                  <span>{task.owner}</span>
                ) : (
                  <span>Owner not specified</span>
                )}
                <span aria-hidden="true">·</span>
                <span>{dateLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{task.priority} priority</span>
                {task.projectName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{task.projectName}</span>
                  </>
                )}
              </p>
            </div>
            <div className="mt-2 flex shrink-0 items-center gap-3 sm:mt-0">
              {task.noteId ? (
                <button
                  type="button"
                  onClick={() => onOpenNote(task.noteId)}
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#315940] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
                >
                  Source note{" "}
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </button>
              ) : (
                <span className="text-xs text-[#818a83]">Manually added</span>
              )}
              <details className="relative">
                <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 rounded px-2 text-xs font-medium text-[#536057] hover:bg-[#f0f3f0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55] [&::-webkit-details-marker]:hidden">
                  Edit <ChevronDown className="size-3.5" aria-hidden="true" />
                </summary>
                <TaskEditor task={task} onSave={onSave} />
              </details>
              <button
                type="button"
                onClick={() => onDelete(task)}
                aria-label={`Delete ${task.title}`}
                className="grid size-9 place-items-center rounded text-[#7a625d] hover:bg-[#fbefec] hover:text-[#8a3329] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8a3329]"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          {error && (
            <p className="mt-2 text-sm text-[#8a3329]" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

function TaskEditor({
  task,
  onSave,
}: {
  task: Task;
  onSave: (id: string, patch: Record<string, unknown>) => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [owner, setOwner] = useState(task.owner ?? "");
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const [dueText, setDueText] = useState(task.dueText ?? "");
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const details = event.currentTarget.closest("details");
    setSaving(true);
    setError("");
    const certainty = dueDate
      ? "explicit"
      : dueText.trim()
        ? "relative"
        : "unknown";
    const timingText = dueDate
      ? dueText.trim() || dueDate
      : dueText.trim() || null;
    try {
      await onSave(task.id, {
        title,
        owner: owner.trim() || null,
        dueDate: dueDate || null,
        dueText: timingText,
        dueCertainty: certainty,
        priority,
      });
      details?.removeAttribute("open");
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="absolute right-0 z-10 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-md border border-[#dce2dc] bg-white p-4 shadow-lg"
    >
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-sm font-semibold">Edit action</h4>
        <span className="text-xs text-[#78837b]">
          Updates are saved immediately
        </span>
      </div>
      <label className="mb-3 block text-xs font-medium text-[#536057]">
        Title
        <input
          required
          maxLength={160}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="mt-1 block min-h-10 w-full rounded border border-[#dce2dc] px-3 text-sm text-[#27312a] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#426c55]"
        />
      </label>
      <label className="mb-3 block text-xs font-medium text-[#536057]">
        Owner <span className="font-normal text-[#7b857d]">· optional</span>
        <input
          maxLength={80}
          value={owner}
          placeholder="Not specified"
          onChange={(event) => setOwner(event.target.value)}
          className="mt-1 block min-h-10 w-full rounded border border-[#dce2dc] px-3 text-sm text-[#27312a] placeholder:text-[#89928b] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#426c55]"
        />
      </label>
      <label className="mb-3 block text-xs font-medium text-[#536057]">
        Due date
        <input
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          className="mt-1 block min-h-10 w-full rounded border border-[#dce2dc] px-3 text-sm text-[#27312a] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#426c55]"
        />
      </label>
      <label className="mb-3 block text-xs font-medium text-[#536057]">
        Original or uncertain timing
        <input
          maxLength={100}
          value={dueText}
          onChange={(event) => setDueText(event.target.value)}
          placeholder="For example, “next week”"
          className="mt-1 block min-h-10 w-full rounded border border-[#dce2dc] px-3 text-sm text-[#27312a] placeholder:text-[#89928b] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#426c55]"
        />
      </label>
      <label className="mb-4 block text-xs font-medium text-[#536057]">
        Priority
        <select
          value={priority}
          onChange={(event) => setPriority(event.target.value as Priority)}
          className="mt-1 block min-h-10 w-full rounded border border-[#dce2dc] bg-white px-3 text-sm capitalize text-[#27312a] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#426c55]"
        >
          <option value="low">Low</option>
          <option value="normal">Normal</option>
          <option value="high">High</option>
        </select>
      </label>
      {error && (
        <p className="mb-3 text-xs text-[#8a3329]" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded bg-[#315940] px-3 text-sm font-medium text-white hover:bg-[#264832] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315940] disabled:opacity-60"
      >
        {saving && (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        )}
        Save changes
      </button>
    </form>
  );
}

function Capture({
  projects,
  onProjectsChange,
  onSaved,
}: {
  projects: Project[];
  onProjectsChange: (project: Project) => void;
  onSaved: () => void;
}) {
  const [note, setNote] = useState("");
  const [projectId, setProjectId] = useState("");
  const [summary, setSummary] = useState("");
  const [actions, setActions] = useState<ActionDraft[] | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [projectBusy, setProjectBusy] = useState(false);
  const [reviewScrollTrigger, setReviewScrollTrigger] = useState(0);
  const analysisSequence = useRef(0);
  const activeAnalysis = useRef<{
    id: number;
    controller: AbortController;
  } | null>(null);
  const reviewSectionRef = useRef<HTMLElement | null>(null);

  useEffect(
    () => () => {
      analysisSequence.current += 1;
      activeAnalysis.current?.controller.abort();
      activeAnalysis.current = null;
    },
    [],
  );

  useEffect(() => {
    if (reviewScrollTrigger === 0) return;
    reviewSectionRef.current?.scrollIntoView?.({
      behavior: "smooth",
      block: "start",
    });
  }, [reviewScrollTrigger]);

  const analyse = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (activeAnalysis.current) return;

    const id = ++analysisSequence.current;
    const controller = new AbortController();
    activeAnalysis.current = { id, controller };
    const timeoutError = new DOMException(
      ANALYSIS_TIMEOUT_MESSAGE,
      "TimeoutError",
    );
    const timeoutId = window.setTimeout(
      () => controller.abort(timeoutError),
      ANALYSIS_REQUEST_TIMEOUT_MS,
    );
    setError("");
    setAnalysing(true);
    try {
      const response = await requestData<unknown>("/api/analyse", {
        method: "POST",
        body: JSON.stringify({ note }),
        signal: controller.signal,
      });
      if (id !== analysisSequence.current) return;
      if (controller.signal.aborted) {
        if (isAnalysisTimeout(controller.signal.reason)) {
          setError(ANALYSIS_TIMEOUT_MESSAGE);
        }
        return;
      }
      const parsedDraft = extractionDraftSchema.safeParse(response);
      if (!parsedDraft.success) {
        throw new Error(
          "The AI returned an invalid response. Please try again.",
        );
      }
      const draft = parsedDraft.data;
      setSummary(draft.summary);
      setActions(
        draft.actions.map((action) => ({
          ...action,
          id: crypto.randomUUID(),
          priority: "normal",
        })),
      );
      setReviewScrollTrigger((trigger) => trigger + 1);
    } catch (analysisError) {
      if (id !== analysisSequence.current) return;
      if (controller.signal.aborted) {
        if (isAnalysisTimeout(controller.signal.reason)) {
          setError(ANALYSIS_TIMEOUT_MESSAGE);
        }
        return;
      }
      setError(getErrorMessage(analysisError));
    } finally {
      window.clearTimeout(timeoutId);
      if (activeAnalysis.current?.id === id) {
        activeAnalysis.current = null;
        setAnalysing(false);
      }
    }
  };

  const changeNote = (value: string) => {
    const active = activeAnalysis.current;
    if (active) {
      analysisSequence.current += 1;
      activeAnalysis.current = null;
      active.controller.abort();
      setAnalysing(false);
    }
    setNote(value);
    setError("");
    if (actions !== null) {
      setActions(null);
      setSummary("");
    }
  };

  const createProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setProjectBusy(true);
    try {
      const project = await requestData<Project>("/api/projects", {
        method: "POST",
        body: JSON.stringify({ name: newProjectName }),
      });
      onProjectsChange(project);
      setProjectId(project.id);
      setNewProjectName("");
      setCreatingProject(false);
    } catch (projectError) {
      setError(getErrorMessage(projectError));
    } finally {
      setProjectBusy(false);
    }
  };

  const updateAction = (id: string, patch: Partial<ActionDraft>) => {
    setActions(
      (current) =>
        current?.map((action) =>
          action.id === id ? { ...action, ...patch } : action,
        ) ?? null,
    );
  };

  const saveReviewed = async () => {
    if (!actions) return;
    setError("");
    setSaving(true);
    try {
      await requestData("/api/notes", {
        method: "POST",
        body: JSON.stringify({
          originalText: note,
          reviewedSummary: summary,
          projectId: projectId || null,
          tasks: actions.map((action) => ({
            title: action.title,
            owner: action.owner?.trim() || null,
            dueDate: action.dueDate,
            dueText: action.dueText,
            dueCertainty: action.dueCertainty,
            priority: action.priority,
            evidenceQuote: action.evidenceQuote?.trim() || null,
          })),
        }),
      });
      setNote("");
      setProjectId("");
      setSummary("");
      setActions(null);
      onSaved();
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const dateChange = (action: ActionDraft, date: string) => {
    updateAction(action.id, {
      dueDate: date || null,
      dueText: date ? date : action.dueText,
      dueCertainty: date ? "explicit" : action.dueText ? "relative" : "unknown",
    });
  };

  return (
    <section aria-labelledby="capture-title" className="mx-auto max-w-3xl">
      <div className="mb-7">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#6d796f]">
          Start with a note
        </p>
        <h1
          id="capture-title"
          className="text-2xl font-semibold tracking-tight sm:text-3xl"
        >
          Capture
        </h1>
        <p className="mt-1 text-sm text-[#68736b]">
          Paste notes or a transcript. Nothing is saved until you approve the
          review.
        </p>
      </div>

      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label
            className="block flex-1 text-sm font-medium text-[#3d4840]"
            htmlFor="capture-project"
          >
            Project{" "}
            <span className="font-normal text-[#7b857d]">· optional</span>
            <select
              id="capture-project"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              className="mt-1 block min-h-11 w-full rounded-md border border-[#dce2dc] bg-white px-3 text-sm text-[#27312a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
            >
              <option value="">No project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setCreatingProject((current) => !current)}
            className="min-h-11 rounded-md border border-[#cbd6cc] bg-white px-3 text-sm font-medium text-[#315940] hover:bg-[#f4f7f4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
          >
            {creatingProject ? "Cancel" : "New project"}
          </button>
        </div>

        {creatingProject && (
          <form
            onSubmit={(event) => void createProject(event)}
            className="flex gap-2"
          >
            <label htmlFor="new-project-name" className="sr-only">
              New project name
            </label>
            <input
              id="new-project-name"
              required
              maxLength={60}
              value={newProjectName}
              onChange={(event) => setNewProjectName(event.target.value)}
              placeholder="Project name"
              className="min-h-11 min-w-0 flex-1 rounded-md border border-[#dce2dc] bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
            />
            <button
              type="submit"
              disabled={projectBusy}
              className="min-h-11 rounded-md bg-[#315940] px-4 text-sm font-medium text-white hover:bg-[#264832] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315940] disabled:opacity-60"
            >
              Create
            </button>
          </form>
        )}

        <form onSubmit={(event) => void analyse(event)} className="space-y-4">
          <label
            htmlFor="capture-note"
            className="block text-sm font-medium text-[#3d4840]"
          >
            Your note
            <textarea
              id="capture-note"
              required
              maxLength={12_000}
              rows={10}
              value={note}
              onChange={(event) => changeNote(event.target.value)}
              placeholder="Paste meeting notes, a study session, or thoughts you want to follow up on…"
              className="mt-1 block min-h-60 w-full resize-y rounded-md border border-[#dce2dc] bg-white px-4 py-3 text-sm leading-6 text-[#27312a] placeholder:text-[#89928b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
            />
          </label>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#78837b]">
              {note.length.toLocaleString()} / 12,000
            </p>
            <button
              type="submit"
              disabled={analysing || note.trim().length === 0}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#315940] px-5 text-sm font-medium text-white hover:bg-[#264832] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315940] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {analysing ? (
                <>
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Analysing note…
                </>
              ) : (
                <>
                  <NotebookPen className="size-4" aria-hidden="true" />
                  Analyse note
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {error && (
        <p
          className="mt-4 rounded-md border border-[#e9c7c1] bg-[#fff9f7] px-4 py-3 text-sm text-[#8a3329]"
          role="alert"
        >
          {error}
          {note.trim() ? " Your original note is still here." : ""}
        </p>
      )}

      {actions !== null && (
        <section
          ref={reviewSectionRef}
          aria-labelledby="review-title"
          className="mt-10 scroll-mt-6 border-t border-[#dce2dc] pt-7"
        >
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#6d796f]">
                Nothing saved yet
              </p>
              <h2
                id="review-title"
                className="text-xl font-semibold tracking-tight"
              >
                Review before saving
              </h2>
            </div>
            <span className="text-xs text-[#78837b]">
              {actions.length} {actions.length === 1 ? "action" : "actions"}
            </span>
          </div>

          <label
            htmlFor="review-summary"
            className="mb-6 block text-sm font-medium text-[#3d4840]"
          >
            Summary
            <textarea
              id="review-summary"
              rows={3}
              maxLength={500}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              className="mt-1 block w-full rounded-md border border-[#dce2dc] bg-white px-3 py-2 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
            />
          </label>

          {actions.length === 0 ? (
            <div className="mb-5 border-y border-[#e1e6e1] py-4">
              <p className="text-sm font-medium">No action items found.</p>
              <p className="mt-1 text-sm text-[#68736b]">
                You can still save the note or add one manually.
              </p>
            </div>
          ) : (
            <div className="mb-5 divide-y divide-[#e1e6e1] border-y border-[#e1e6e1]">
              {actions.map((action, index) => (
                <ActionEditor
                  key={action.id}
                  action={action}
                  index={index}
                  onChange={updateAction}
                  onDateChange={dateChange}
                  onRemove={() =>
                    setActions(
                      (current) =>
                        current?.filter((item) => item.id !== action.id) ?? [],
                    )
                  }
                />
              ))}
            </div>
          )}

          <div className="mb-6 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() =>
                setActions((current) => [...(current ?? []), emptyAction()])
              }
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-[#cbd6cc] bg-white px-3 text-sm font-medium text-[#315940] hover:bg-[#f4f7f4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
            >
              <Plus className="size-4" aria-hidden="true" />
              Add an action
            </button>
            <p className="self-center text-xs text-[#78837b]">
              Missing owners and uncertain dates stay unconfirmed unless you
              edit them.
            </p>
          </div>
          <button
            type="button"
            disabled={
              saving ||
              !summary.trim() ||
              actions.some((action) => !action.title.trim())
            }
            onClick={() => void saveReviewed()}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-[#315940] px-5 text-sm font-medium text-white hover:bg-[#264832] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315940] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {saving ? (
              <>
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />{" "}
                Saving…
              </>
            ) : (
              <>
                <Check className="size-4" aria-hidden="true" /> Save note and
                actions
              </>
            )}
          </button>
        </section>
      )}
    </section>
  );
}

function ActionEditor({
  action,
  index,
  onChange,
  onDateChange,
  onRemove,
}: {
  action: ActionDraft;
  index: number;
  onChange: (id: string, patch: Partial<ActionDraft>) => void;
  onDateChange: (action: ActionDraft, date: string) => void;
  onRemove: () => void;
}) {
  return (
    <article className="py-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-[#344138]">
          Action {index + 1}
        </h3>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex min-h-9 items-center gap-1 rounded px-2 text-xs font-medium text-[#81544d] hover:bg-[#fbefec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8a3329]"
        >
          <X className="size-3.5" aria-hidden="true" />
          Remove
        </button>
      </div>
      <label className="mb-3 block text-sm font-medium text-[#3d4840]">
        Action title
        <input
          required
          maxLength={160}
          value={action.title}
          onChange={(event) =>
            onChange(action.id, { title: event.target.value })
          }
          className="mt-1 block min-h-11 w-full rounded-md border border-[#dce2dc] bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
        />
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-[#3d4840]">
          Owner
          <input
            maxLength={80}
            value={action.owner ?? ""}
            placeholder="Not specified"
            onChange={(event) => {
              const owner = event.target.value;
              onChange(action.id, { owner: owner.trim() ? owner : null });
            }}
            className="mt-1 block min-h-11 w-full rounded-md border border-[#dce2dc] bg-white px-3 text-sm placeholder:text-[#89928b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
          />
        </label>
        <label className="block text-sm font-medium text-[#3d4840]">
          Confirmed due date
          <input
            type="date"
            value={action.dueDate ?? ""}
            onChange={(event) => onDateChange(action, event.target.value)}
            className="mt-1 block min-h-11 w-full rounded-md border border-[#dce2dc] bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
          />
          {!action.dueDate && (
            <span className="mt-1 block text-xs font-normal text-[#78837b]">
              Not specified
            </span>
          )}
        </label>
      </div>
      <label className="mt-3 block text-sm font-medium text-[#3d4840]">
        Original or uncertain timing
        <input
          maxLength={100}
          value={action.dueText ?? ""}
          placeholder="Not specified"
          onChange={(event) => {
            const dueText = event.target.value || null;
            onChange(action.id, {
              dueText,
              dueCertainty: action.dueDate
                ? "explicit"
                : dueText
                  ? "relative"
                  : "unknown",
            });
          }}
          className="mt-1 block min-h-11 w-full rounded-md border border-[#dce2dc] bg-white px-3 text-sm placeholder:text-[#89928b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
        />
        {action.dueCertainty === "relative" && (
          <span className="mt-1 block text-xs font-normal text-[#785c28]">
            Date not confirmed · no calendar date has been inferred
          </span>
        )}
        {action.dueCertainty === "explicit" && (
          <span className="mt-1 block text-xs font-normal text-[#68736b]">
            Explicit date · source wording retained
          </span>
        )}
        {action.dueCertainty === "unknown" && (
          <span className="mt-1 block text-xs font-normal text-[#78837b]">
            Timing not specified
          </span>
        )}
      </label>
      {action.evidenceQuote && (
        <blockquote className="mt-3 border-l-2 border-[#cbd6cc] pl-3 text-sm leading-5 text-[#68736b]">
          “{action.evidenceQuote}”
        </blockquote>
      )}
      <p className="mt-2 text-xs text-[#78837b]">
        Priority defaults to Normal. Set it after saving in Workspace.
      </p>
    </article>
  );
}

function Notes({
  notes,
  selectedNote,
  selectedNoteId,
  onSelect,
  onOpenTask,
}: {
  notes: NoteSummary[];
  selectedNote: NoteDetail | null;
  selectedNoteId: string | null;
  onSelect: (id: string) => void;
  onOpenTask: (taskId: string) => void;
}) {
  return (
    <section aria-labelledby="notes-title">
      <div className="mb-7">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#6d796f]">
          Your source material
        </p>
        <h1
          id="notes-title"
          className="text-2xl font-semibold tracking-tight sm:text-3xl"
        >
          Notes
        </h1>
        <p className="mt-1 text-sm text-[#68736b]">
          Original notes stay unchanged after saving.
        </p>
      </div>
      {notes.length === 0 ? (
        <div className="border-y border-[#e1e6e1] py-12">
          <h2 className="text-base font-medium">No saved notes yet</h2>
          <p className="mt-1 text-sm text-[#68736b]">
            Notes you approve will be kept here with their source actions.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-0 border-y border-[#e1e6e1] lg:grid-cols-[minmax(15rem,0.8fr)_minmax(0,1.5fr)]">
          <aside
            aria-label="Saved notes"
            className="divide-y divide-[#e8ece8] lg:border-r lg:border-[#e1e6e1]"
          >
            {notes.map((note) => (
              <button
                key={note.id}
                type="button"
                aria-current={selectedNoteId === note.id ? "true" : undefined}
                onClick={() => onSelect(note.id)}
                className={`block w-full px-4 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#426c55] ${
                  selectedNoteId === note.id ? "bg-[#edf3ee]" : "hover:bg-white"
                }`}
              >
                <span className="block text-sm font-medium text-[#27312a]">
                  {note.reviewedSummary || "Untitled note"}
                </span>
                <span className="mt-1 block line-clamp-2 text-xs leading-5 text-[#68736b]">
                  {note.originalText}
                </span>
                <span className="mt-2 flex items-center gap-2 text-xs text-[#7b857d]">
                  <span>{note.projectName ?? "No project"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTimestampInJohannesburg(note.createdAt)}</span>
                </span>
              </button>
            ))}
          </aside>
          <div className="min-h-72 px-4 py-5 sm:px-6">
            {!selectedNoteId ? (
              <p className="py-12 text-sm text-[#68736b]">
                Choose a note to view its original text and actions.
              </p>
            ) : !selectedNote ? (
              <p
                className="flex items-center gap-2 py-12 text-sm text-[#68736b]"
                role="status"
              >
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
                Loading note…
              </p>
            ) : (
              <article>
                <div className="mb-5 border-b border-[#e1e6e1] pb-4">
                  <p className="text-xs font-medium text-[#68736b]">
                    {selectedNote.projectName ?? "No project"}
                    <span aria-hidden="true"> · </span>
                    {formatTimestampInJohannesburg(selectedNote.createdAt)}
                  </p>
                  <h2 className="mt-2 text-lg font-semibold leading-6 text-[#27312a]">
                    {selectedNote.reviewedSummary}
                  </h2>
                </div>
                <section aria-labelledby="original-note-heading">
                  <h3
                    id="original-note-heading"
                    className="text-xs font-semibold uppercase tracking-wide text-[#68736b]"
                  >
                    Original note
                  </h3>
                  <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm leading-6 text-[#3d4840]">
                    {selectedNote.originalText}
                  </pre>
                </section>
                <section
                  aria-labelledby="note-actions-heading"
                  className="mt-7"
                >
                  <h3
                    id="note-actions-heading"
                    className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#68736b]"
                  >
                    Linked actions
                  </h3>
                  {selectedNote.tasks.length === 0 ? (
                    <p className="py-3 text-sm text-[#68736b]">
                      No actions were saved with this note.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#e8ece8] border-y border-[#e1e6e1]">
                      {selectedNote.tasks.map((task) => (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p
                              className={`text-sm font-medium ${task.status === "done" ? "text-[#738078] line-through" : "text-[#27312a]"}`}
                            >
                              {task.title}
                            </p>
                            <p className="mt-1 text-xs text-[#68736b]">
                              {task.status === "done" ? "Completed" : "Open"}
                              <span aria-hidden="true"> · </span>
                              {task.dueDate
                                ? formatDateOnly(task.dueDate)
                                : task.dueText || "No due date"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenTask(task.id)}
                            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded px-2 text-xs font-medium text-[#315940] hover:bg-[#f0f4f0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426c55]"
                          >
                            View task{" "}
                            <ArrowUpRight
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </article>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
