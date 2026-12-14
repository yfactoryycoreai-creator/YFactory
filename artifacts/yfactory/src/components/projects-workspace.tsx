import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  ArrowLeft,
  ArrowUp,
  FileCode2,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Lock,
  Menu,
  MessageSquare,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import { useModalHistory } from "@/hooks/use-modal-history";
import { formatFileSize } from "@/lib/chatAttachments";
import type { ChatConversationSummary, ChatModelOption } from "@/lib/chatApi";
import {
  calculateProjectFilesTotalBytes,
  createProjectTextNote,
  MAX_PROJECT_DESC_CHARS,
  MAX_PROJECT_FILES,
  MAX_PROJECT_INSTRUCTIONS_CHARS,
  MAX_PROJECT_NAME_CHARS,
  MAX_PROJECT_TOTAL_BYTES,
  prepareProjectFileUpload,
  ProjectFileValidationError,
  type ProjectFileItem,
  type ProjectRecord,
} from "@/lib/projectsStore";
import "./projects-workspace.css";

export type ProjectsWorkspaceProps = {
  dir: "rtl" | "ltr";
  locale: string;
  projects: ProjectRecord[];
  activeProjectId: string | null;
  conversations: ChatConversationSummary[];
  selectedModel: ChatModelOption | null;
  formatRelTime: (ts: number) => string;
  onOpenDrawer: () => void;
  onSelectProject: (projectId: string | null) => void;
  onCreateProject: (input: { name: string; description: string }) => Promise<ProjectRecord>;
  onUpdateProject: (
    projectId: string,
    patch: Partial<Pick<ProjectRecord, "name" | "description" | "instructions" | "files">>,
  ) => Promise<ProjectRecord>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onOpenConversation: (convId: string) => void;
  onOpenConvMenu?: (e: ReactMouseEvent<HTMLButtonElement>, convId: string) => void;
  moreOptsLabel?: string;
  onStartProjectConversation: (project: ProjectRecord, promptText: string) => void;
  onOpenModelPicker: () => void;
};

type ProjectCardRowProps = {
  project: ProjectRecord;
  convCount: number;
  timeLabel: string;
  convsLabel: string;
  filesLabel: string;
  privateLabel: string;
  onOpen: (projectId: string) => void;
};

const MemoProjectCard = memo(function MemoProjectCard({
  project,
  convCount,
  timeLabel,
  convsLabel,
  filesLabel,
  privateLabel,
  onOpen,
}: ProjectCardRowProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      className="yf-proj-card"
      onClick={() => onOpen(project.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(project.id);
        }
      }}
      data-testid={`project-card-${project.id}`}
    >
      <div className="yf-proj-card-top">
        <div className="yf-proj-card-title-wrap">
          <h3 dir="auto">{project.name}</h3>
          <span className="yf-proj-private-pill">
            <Lock size={11} aria-hidden="true" />
            <span>{privateLabel}</span>
          </span>
        </div>
        <span className="yf-proj-card-time">{timeLabel}</span>
      </div>
      {project.description && (
        <p className="yf-proj-card-desc" dir="auto">
          {project.description}
        </p>
      )}
      <div className="yf-proj-card-stats">
        <span>
          <MessageSquare size={13} aria-hidden="true" />
          {convCount} {convsLabel}
        </span>
        <span>
          <FileText size={13} aria-hidden="true" />
          {project.files.length} {filesLabel}
        </span>
      </div>
    </div>
  );
});

type ProjectConvRowProps = {
  conv: ChatConversationSummary;
  timeLabel: string;
  moreOptsLabel: string;
  onOpen: (convId: string) => void;
  onOpenMenu?: (e: ReactMouseEvent<HTMLButtonElement>, convId: string) => void;
};

const MemoProjectConvRow = memo(function MemoProjectConvRow({
  conv,
  timeLabel,
  moreOptsLabel,
  onOpen,
  onOpenMenu,
}: ProjectConvRowProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      className="yf-proj-conv-row"
      onClick={() => onOpen(conv.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(conv.id);
        }
      }}
      data-testid={`project-conv-${conv.id}`}
    >
      <span className="yf-proj-conv-icon" aria-hidden="true">
        <MessageSquare size={16} />
      </span>
      <span className="yf-proj-conv-body">
        <strong dir="auto">{conv.title}</strong>
        {conv.lastMessagePreview && (
          <small dir="auto">{conv.lastMessagePreview}</small>
        )}
      </span>
      <span className="yf-proj-conv-time">{timeLabel}</span>
      {onOpenMenu && (
        <button
          type="button"
          className="yf-proj-conv-more"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onOpenMenu(e, conv.id);
          }}
          aria-label={moreOptsLabel}
          data-testid={`project-conv-more-${conv.id}`}
        >
          <MoreVertical size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
});

type ProjectFileRowProps = {
  file: ProjectFileItem;
  deleteLabel: string;
  onDelete: (fileId: string) => void;
};

const MemoProjectFileRow = memo(function MemoProjectFileRow({
  file,
  deleteLabel,
  onDelete,
}: ProjectFileRowProps) {
  return (
    <div className="yf-proj-file-row" data-testid={`project-file-${file.id}`}>
      {file.kind === "image" && file.dataUrl ? (
        <img src={file.dataUrl} alt={file.name} className="yf-proj-file-thumb" />
      ) : (
        <span className="yf-proj-file-icon" aria-hidden="true">
          {file.name.match(/\.(ts|tsx|js|jsx|py|json|css|html|sql|md)$/i) ? (
            <FileCode2 size={18} />
          ) : (
            <FileText size={18} />
          )}
        </span>
      )}
      <div className="yf-proj-file-meta">
        <strong dir="auto">{file.name}</strong>
        <small dir="ltr">
          {file.kind === "image" ? "IMAGE" : "TEXT"} · {formatFileSize(file.sizeBytes)}
        </small>
      </div>
      <button
        type="button"
        className="yf-proj-file-del"
        onClick={() => onDelete(file.id)}
        aria-label={deleteLabel}
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </div>
  );
});

export default function ProjectsWorkspace({
  dir,
  locale,
  projects,
  activeProjectId,
  conversations,
  selectedModel,
  formatRelTime,
  onOpenDrawer,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onOpenConversation,
  onOpenConvMenu,
  moreOptsLabel,
  onStartProjectConversation,
  onOpenModelPicker,
}: ProjectsWorkspaceProps) {
  const normLocale = locale.toLowerCase();
  const isAr = normLocale.startsWith("ar");
  const isFr = normLocale.startsWith("fr");
  const tr = useCallback(
    (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr],
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [formModal, setFormModal] = useState<{
    mode: "create" | "edit";
    projectId?: string;
    name: string;
    description: string;
  } | null>(null);
  const [formBusy, setFormBusy] = useState(false);

  const [hubMenuOpen, setHubMenuOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Full-height Instructions Editor
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [instructionsDraft, setInstructionsDraft] = useState("");
  const [instructionsBusy, setInstructionsBusy] = useState(false);

  // Project Knowledge Files Sheet
  const [filesSheetOpen, setFilesSheetOpen] = useState(false);
  const [noteComposerOpen, setNoteComposerOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [filesBusy, setFilesBusy] = useState(false);
  const [filesError, setFilesError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Dedicated Project Composer
  const [composerDraft, setComposerDraft] = useState("");
  const hubMenuRef = useRef<HTMLDivElement>(null);

  const activeProject = useMemo(
    () => (activeProjectId ? projects.find((p) => p.id === activeProjectId) ?? null : null),
    [projects, activeProjectId],
  );

  useModalHistory(formModal !== null, () => setFormModal(null));
  useModalHistory(instructionsOpen, () => setInstructionsOpen(false));
  useModalHistory(deleteConfirmId !== null, () => setDeleteConfirmId(null));

  useEffect(() => {
    if (!hubMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!hubMenuRef.current?.contains(e.target as Node)) {
        setHubMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [hubMenuOpen]);

  const convCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of conversations) {
      if (c.projectId) {
        map.set(c.projectId, (map.get(c.projectId) ?? 0) + 1);
      }
    }
    return map;
  }, [conversations]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLocaleLowerCase().includes(q) ||
        p.description.toLocaleLowerCase().includes(q),
    );
  }, [projects, searchQuery]);

  const projectConversations = useMemo(() => {
    if (!activeProject) return [];
    return conversations.filter((c) => c.projectId === activeProject.id);
  }, [conversations, activeProject]);

  const handleOpenCreateModal = () => {
    setFormModal({ mode: "create", name: "", description: "" });
  };

  const handleOpenEditModal = (project: ProjectRecord) => {
    setHubMenuOpen(false);
    setFormModal({
      mode: "edit",
      projectId: project.id,
      name: project.name,
      description: project.description,
    });
  };

  const handleSubmitForm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!formModal || formBusy) return;
    const cleanName = formModal.name.trim();
    if (!cleanName) return;
    setFormBusy(true);
    try {
      if (formModal.mode === "create") {
        const created = await onCreateProject({
          name: cleanName,
          description: formModal.description.trim(),
        });
        setFormModal(null);
        onSelectProject(created.id);
      } else if (formModal.projectId) {
        await onUpdateProject(formModal.projectId, {
          name: cleanName,
          description: formModal.description.trim(),
        });
        setFormModal(null);
      }
    } finally {
      setFormBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmId || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await onDeleteProject(deleteConfirmId);
      if (activeProjectId === deleteConfirmId) {
        onSelectProject(null);
      }
      setDeleteConfirmId(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleOpenInstructions = () => {
    if (!activeProject) return;
    setInstructionsDraft(activeProject.instructions);
    setInstructionsOpen(true);
  };

  const handleSaveInstructions = async () => {
    if (!activeProject || instructionsBusy) return;
    setInstructionsBusy(true);
    try {
      await onUpdateProject(activeProject.id, {
        instructions: instructionsDraft.slice(0, MAX_PROJECT_INSTRUCTIONS_CHARS),
      });
      setInstructionsOpen(false);
    } finally {
      setInstructionsBusy(false);
    }
  };

  const mapFileValidationError = useCallback(
    (err: unknown): string => {
      if (err instanceof ProjectFileValidationError) {
        switch (err.code) {
          case "limit_reached":
            return tr(
              `الحد الأقصى ${MAX_PROJECT_FILES} ملفاً لكل مشروع.`,
              `Maximum ${MAX_PROJECT_FILES} fichiers par projet.`,
              `Maximum ${MAX_PROJECT_FILES} files per project.`,
            );
          case "unsupported_type":
            return tr(
              "نوع الملف غير مدعوم. استخدم نصاً أو كوداً أو صوراً.",
              "Format non pris en charge. Utilisez texte, code ou images.",
              "Unsupported file type. Use text, code, or images.",
            );
          case "empty_file":
            return tr("الملف فارغ.", "Le fichier est vide.", "The file is empty.");
          case "file_too_large":
            return tr(
              "حجم الملف يتجاوز الحد المسموح به.",
              "Ce fichier dépasse la taille maximale autorisée.",
              "This file exceeds the per-item size limit.",
            );
          case "project_quota_exceeded":
            return tr(
              `تجاوز الحجم الإجمالي للمشروع الحد (${formatFileSize(MAX_PROJECT_TOTAL_BYTES)}).`,
              `La taille totale du projet dépasse la limite (${formatFileSize(MAX_PROJECT_TOTAL_BYTES)}).`,
              `Total project knowledge exceeds the ${formatFileSize(MAX_PROJECT_TOTAL_BYTES)} limit.`,
            );
          default:
            return tr("تعذّرت قراءة الملف.", "Impossible de lire le fichier.", "Could not read file.");
        }
      }
      return tr("تعذّرت إضافة الملف.", "Impossible d'ajouter le fichier.", "Could not add file.");
    },
    [tr],
  );

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!activeProject || selected.length === 0) return;

    setFilesError("");
    setFilesBusy(true);
    try {
      let nextFiles = [...activeProject.files];
      for (const file of selected) {
        const prepared = await prepareProjectFileUpload(file, nextFiles);
        nextFiles = [...nextFiles, prepared];
      }
      await onUpdateProject(activeProject.id, { files: nextFiles });
    } catch (err) {
      setFilesError(mapFileValidationError(err));
    } finally {
      setFilesBusy(false);
    }
  };

  const handleAddTextNote = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeProject || filesBusy) return;
    setFilesError("");
    setFilesBusy(true);
    try {
      const note = createProjectTextNote(noteTitle, noteContent, activeProject.files);
      await onUpdateProject(activeProject.id, {
        files: [...activeProject.files, note],
      });
      setNoteTitle("");
      setNoteContent("");
      setNoteComposerOpen(false);
    } catch (err) {
      setFilesError(mapFileValidationError(err));
    } finally {
      setFilesBusy(false);
    }
  };

  const handleDeleteProjectFile = useCallback(
    async (fileId: string) => {
      if (!activeProject) return;
      setFilesError("");
      const nextFiles = activeProject.files.filter((f) => f.id !== fileId);
      await onUpdateProject(activeProject.id, { files: nextFiles });
    },
    [activeProject, onUpdateProject],
  );

  const handleComposerSend = () => {
    if (!activeProject) return;
    const clean = composerDraft.trim();
    if (!clean) return;
    setComposerDraft("");
    onStartProjectConversation(activeProject, clean);
  };

  const handleComposerKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleComposerSend();
    }
  };

  const totalFilesBytes = activeProject
    ? calculateProjectFilesTotalBytes(activeProject.files)
    : 0;

  return (
    <section
      className="yf-projects-screen"
      dir={dir}
      data-testid="projects-workspace"
    >
      {/* Hidden input for Project Knowledge File Uploads */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="chat-hidden-input"
        accept={[
          ".txt",
          ".md",
          ".json",
          ".csv",
          ".tsv",
          ".xml",
          ".yaml",
          ".yml",
          ".html",
          ".css",
          ".js",
          ".jsx",
          ".ts",
          ".tsx",
          ".py",
          ".sql",
          ".log",
          "text/*",
          "application/json",
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/gif",
        ].join(",")}
        onChange={(e) => void handleFilesSelected(e)}
      />

      {!activeProject ? (
        /* ==================== PROJECTS DIRECTORY VIEW ==================== */
        <>
          <header className="yf-proj-header">
            <button
              type="button"
              className="chat-icon-button"
              onClick={onOpenDrawer}
              aria-label={tr("فتح القائمة", "Ouvrir le menu", "Open menu")}
              data-testid="button-projects-menu"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <h1 className="yf-proj-header-title">
              {tr("المشاريع", "Projets", "Projects")}
            </h1>
            <button
              type="button"
              className="yf-proj-new-cta"
              onClick={handleOpenCreateModal}
              data-testid="button-new-project"
            >
              <Plus size={16} aria-hidden="true" />
              <span>{tr("مشروع جديد", "Nouveau projet", "New Project")}</span>
            </button>
          </header>

          <div className="yf-proj-directory-body">
            {projects.length > 0 && (
              <div className="yf-proj-search-box">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  inputMode="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr(
                    "ابحث في المشاريع...",
                    "Rechercher un projet...",
                    "Search projects...",
                  )}
                  aria-label={tr(
                    "ابحث في المشاريع",
                    "Rechercher un projet",
                    "Search projects",
                  )}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="yf-drawer-search-clear"
                    onClick={() => setSearchQuery("")}
                    aria-label={tr("مسح", "Effacer", "Clear")}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {filteredProjects.length === 0 ? (
              <div className="yf-proj-empty">
                <span className="yf-proj-empty-icon" aria-hidden="true">
                  <FolderKanban size={28} />
                </span>
                <h2>
                  {searchQuery.trim()
                    ? tr("لا توجد مشاريع مطابقة", "Aucun projet trouvé", "No matching projects")
                    : tr("أنشئ مشروعك الأول", "Créez votre premier projet", "Create your first project")}
                </h2>
                <p>
                  {tr(
                    "اجمع التعليمات المخصّصة والملفات المرجعية والمحادثات المرتبطة في مساحة عمل واحدة منظّمة.",
                    "Regroupez vos instructions personnalisées, fichiers de référence et conversations dans un espace dédié.",
                    "Organize custom instructions, reference files, and related conversations in one dedicated workspace.",
                  )}
                </p>
                {!searchQuery.trim() && (
                  <button
                    type="button"
                    className="yf-proj-new-cta is-large"
                    onClick={handleOpenCreateModal}
                  >
                    <Plus size={18} aria-hidden="true" />
                    <span>{tr("مشروع جديد", "Nouveau projet", "New Project")}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="yf-proj-grid" data-testid="projects-list">
                {filteredProjects.map((proj) => (
                  <MemoProjectCard
                    key={proj.id}
                    project={proj}
                    convCount={convCountByProject.get(proj.id) ?? 0}
                    timeLabel={formatRelTime(proj.updatedAt)}
                    convsLabel={tr("محادثات", "chats", "chats")}
                    filesLabel={tr("ملفات", "fichiers", "files")}
                    privateLabel={tr("خاص", "Privé", "Private")}
                    onOpen={onSelectProject}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        /* ==================== DEDICATED PROJECT HUB VIEW ==================== */
        <>
          <header className="yf-proj-header">
            <button
              type="button"
              className="chat-icon-button"
              onClick={() => onSelectProject(null)}
              aria-label={tr("العودة للمشاريع", "Retour aux projets", "Back to projects")}
              data-testid="button-project-hub-back"
            >
              <ArrowLeft size={20} className="rtl:rotate-180" aria-hidden="true" />
            </button>
            <div className="yf-proj-hub-head-meta">
              <div className="yf-proj-hub-title-row">
                <h1 dir="auto" data-testid="project-hub-title">
                  {activeProject.name}
                </h1>
                <span className="yf-proj-private-pill">
                  <Lock size={11} aria-hidden="true" />
                  <span>{tr("خاص", "Privé", "Private")}</span>
                </span>
              </div>
            </div>
            <div className="yf-proj-hub-menu-wrap" ref={hubMenuRef}>
              <button
                type="button"
                className="chat-icon-button"
                onClick={() => setHubMenuOpen((prev) => !prev)}
                aria-label={tr("خيارات المشروع", "Options du projet", "Project options")}
                aria-expanded={hubMenuOpen}
                data-testid="button-project-hub-menu"
              >
                <MoreVertical size={20} aria-hidden="true" />
              </button>
              {hubMenuOpen && (
                <div className="yf-proj-dropdown" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleOpenEditModal(activeProject)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                    <span>{tr("تعديل المشروع", "Modifier le projet", "Edit project")}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="is-danger"
                    onClick={() => {
                      setHubMenuOpen(false);
                      setDeleteConfirmId(activeProject.id);
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    <span>{tr("حذف المشروع", "Supprimer le projet", "Delete project")}</span>
                  </button>
                </div>
              )}
            </div>
          </header>

          <div className="yf-proj-hub-scroll">
            {activeProject.description && (
              <p className="yf-proj-hub-desc" dir="auto">
                {activeProject.description}
              </p>
            )}

            {/* Two crisp side-by-side cards (Claude mobile layout) */}
            <div className="yf-proj-hub-cards">
              <button
                type="button"
                className="yf-proj-hub-card"
                onClick={handleOpenInstructions}
                data-testid="project-card-instructions"
              >
                <div className="yf-proj-hub-card-head">
                  <span className="yf-proj-hub-card-icon" aria-hidden="true">
                    <SlidersHorizontal size={17} />
                  </span>
                  <strong>{tr("التعليمات", "Instructions", "Instructions")}</strong>
                </div>
                <p dir="auto">
                  {activeProject.instructions.trim()
                    ? activeProject.instructions.trim()
                    : tr(
                        "أضف تعليمات مخصّصة لتوجيه ردود الذكاء الاصطناعي في هذا المشروع.",
                        "Ajoutez des instructions personnalisées pour guider l'IA dans ce projet.",
                        "Add custom instructions to guide the AI across this project.",
                      )}
                </p>
              </button>

              <button
                type="button"
                className="yf-proj-hub-card"
                onClick={() => {
                  setFilesError("");
                  setFilesSheetOpen(true);
                }}
                data-testid="project-card-files"
              >
                <div className="yf-proj-hub-card-head">
                  <span className="yf-proj-hub-card-icon" aria-hidden="true">
                    <FileText size={17} />
                  </span>
                  <strong>{tr("الملفات", "Fichiers", "Files")}</strong>
                </div>
                <p>
                  {activeProject.files.length > 0
                    ? tr(
                        `${activeProject.files.length} ملفات · ${formatFileSize(totalFilesBytes)}`,
                        `${activeProject.files.length} fichiers · ${formatFileSize(totalFilesBytes)}`,
                        `${activeProject.files.length} files · ${formatFileSize(totalFilesBytes)}`,
                      )
                    : tr(
                        "أضف ملفات كود أو نصوصاً أو ملاحظات أو صوراً مرجعية.",
                        "Ajoutez des fichiers texte, code, notes ou images de référence.",
                        "Add code, text files, pasted notes, or reference images.",
                      )}
                </p>
              </button>
            </div>

            {/* Project Conversations List */}
            <div className="yf-proj-convs-section">
              <div className="yf-proj-convs-head">
                <h2>{tr("محادثات المشروع", "Conversations du projet", "Project conversations")}</h2>
                <span>{projectConversations.length}</span>
              </div>
              {projectConversations.length === 0 ? (
                <div className="yf-proj-convs-empty">
                  <MessageSquare size={20} aria-hidden="true" />
                  <span>
                    {tr(
                      "ابدأ أول محادثة في هذا المشروع من الشريط بالأسفل.",
                      "Démarrez votre première conversation dans ce projet ci-dessous.",
                      "Start your first conversation in this project below.",
                    )}
                  </span>
                </div>
              ) : (
                <div className="yf-proj-convs-list">
                  {projectConversations.map((conv) => (
                    <MemoProjectConvRow
                      key={conv.id}
                      conv={conv}
                      timeLabel={formatRelTime(conv.updatedAt)}
                      moreOptsLabel={
                        moreOptsLabel ??
                        tr("خيارات إضافية", "Plus d'options", "More options")
                      }
                      onOpen={onOpenConversation}
                      onOpenMenu={onOpenConvMenu}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Project Composer pinned at the bottom */}
          <footer className="yf-proj-composer-wrap">
            <div className="yf-proj-composer-box">
              <textarea
                rows={1}
                value={composerDraft}
                onChange={(e) => setComposerDraft(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={tr(
                  `ابدأ محادثة داخل "${activeProject.name}"...`,
                  `Démarrer dans « ${activeProject.name} »...`,
                  `Message in "${activeProject.name}"...`,
                )}
                aria-label={tr(
                  "رسالة جديدة في المشروع",
                  "Nouveau message dans le projet",
                  "New message in project",
                )}
                data-testid="input-project-composer"
              />
              <div className="yf-proj-composer-bar">
                <button
                  type="button"
                  className="yf-proj-model-chip"
                  onClick={onOpenModelPicker}
                >
                  <Layers size={14} aria-hidden="true" />
                  <span dir="ltr">
                    {selectedModel?.modelName ??
                      tr("اختر نموذجاً", "Choisir un modèle", "Select model")}
                  </span>
                </button>
                <button
                  type="button"
                  className="yf-proj-send-btn"
                  disabled={!composerDraft.trim() || !selectedModel}
                  onClick={handleComposerSend}
                  aria-label={tr("إرسال", "Envoyer", "Send")}
                  data-testid="button-project-composer-send"
                >
                  <ArrowUp size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          </footer>
        </>
      )}

      {/* ==================== CREATE / EDIT PROJECT MODAL ==================== */}
      {formModal && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          dir={dir}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !formBusy) setFormModal(null);
          }}
          data-testid="project-form-modal"
        >
          <form className="chat-dialog-card yf-proj-form-card" onSubmit={handleSubmitForm}>
            <h2>
              {formModal.mode === "create"
                ? tr("مشروع جديد", "Nouveau projet", "New Project")
                : tr("تعديل المشروع", "Modifier le projet", "Edit Project")}
            </h2>

            <label className="yf-proj-field">
              <span>{tr("اسم المشروع", "Nom", "Name")}</span>
              <input
                type="text"
                maxLength={MAX_PROJECT_NAME_CHARS}
                className="chat-dialog-input"
                placeholder={tr(
                  "على ماذا تعمل؟",
                  "Sur quoi travaillez-vous ?",
                  "What are you working on?",
                )}
                value={formModal.name}
                onChange={(e) =>
                  setFormModal((prev) => (prev ? { ...prev, name: e.target.value } : null))
                }
                autoFocus
                required
                data-testid="input-project-name"
              />
            </label>

            <label className="yf-proj-field">
              <span>{tr("الوصف", "Description", "Description")}</span>
              <textarea
                rows={3}
                maxLength={MAX_PROJECT_DESC_CHARS}
                className="yf-proj-textarea"
                placeholder={tr(
                  "ما الذي تسعى لتحقيقه؟",
                  "Que cherchez-vous à accomplir ?",
                  "What are you trying to achieve?",
                )}
                value={formModal.description}
                onChange={(e) =>
                  setFormModal((prev) =>
                    prev ? { ...prev, description: e.target.value } : null,
                  )
                }
                data-testid="input-project-description"
              />
            </label>

            <div className="chat-dialog-actions">
              <button
                type="button"
                className="chat-edit-cancel"
                disabled={formBusy}
                onClick={() => setFormModal(null)}
              >
                {tr("إلغاء", "Annuler", "Cancel")}
              </button>
              <button
                type="submit"
                className="chat-edit-save"
                disabled={formBusy || !formModal.name.trim()}
                data-testid="button-save-project"
              >
                {formModal.mode === "create"
                  ? tr("إنشاء المشروع", "Créer le projet", "Create project")
                  : tr("حفظ", "Enregistrer", "Save")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== FULL-HEIGHT INSTRUCTIONS EDITOR ==================== */}
      {instructionsOpen && activeProject && (
        <div
          className="yf-proj-full-editor"
          role="dialog"
          aria-modal="true"
          dir={dir}
          data-testid="project-instructions-editor"
        >
          <header className="yf-proj-full-editor-head">
            <button
              type="button"
              className="chat-icon-button"
              onClick={() => setInstructionsOpen(false)}
              aria-label={tr("إغلاق", "Fermer", "Close")}
            >
              <X size={20} aria-hidden="true" />
            </button>
            <div className="yf-proj-full-editor-title">
              <h2>{tr("تعليمات المشروع", "Instructions du projet", "Project instructions")}</h2>
              <small dir="auto">{activeProject.name}</small>
            </div>
            <button
              type="button"
              className="yf-proj-new-cta"
              disabled={instructionsBusy}
              onClick={() => void handleSaveInstructions()}
              data-testid="button-save-project-instructions"
            >
              {tr("حفظ", "Enregistrer", "Save")}
            </button>
          </header>

          <div className="yf-proj-full-editor-body">
            <textarea
              value={instructionsDraft}
              onChange={(e) => setInstructionsDraft(e.target.value)}
              maxLength={MAX_PROJECT_INSTRUCTIONS_CHARS}
              placeholder={tr(
                "اكتب القواعد أو الأسلوب أو الدور أو السياق الدائم الذي يجب على النموذج اتباعه في كل محادثة داخل هذا المشروع...",
                "Définissez le rôle, le ton, les règles ou le contexte persistant que l'IA doit suivre dans chaque conversation de ce projet...",
                "Write persistent role, tone, formatting rules, or domain context the AI should follow in every conversation in this project...",
              )}
              data-testid="textarea-project-instructions"
            />
          </div>

          <footer className="yf-proj-full-editor-foot">
            <span dir="ltr">
              {instructionsDraft.length.toLocaleString()} /{" "}
              {MAX_PROJECT_INSTRUCTIONS_CHARS.toLocaleString()}
            </span>
          </footer>
        </div>
      )}

      {/* ==================== PROJECT KNOWLEDGE FILES SHEET ==================== */}
      <SmoothBottomSheet
        open={filesSheetOpen && Boolean(activeProject)}
        title={tr("ملفات المشروع", "Fichiers du projet", "Project files")}
        subtitle={
          activeProject
            ? `${activeProject.files.length}/${MAX_PROJECT_FILES} · ${formatFileSize(totalFilesBytes)} / ${formatFileSize(MAX_PROJECT_TOTAL_BYTES)}`
            : undefined
        }
        dir={dir}
        locale={locale}
        initialHeight="tall"
        testId="project-files-sheet"
        onClose={() => {
          setFilesSheetOpen(false);
          setNoteComposerOpen(false);
          setFilesError("");
        }}
      >
        {activeProject && (
          <div className="yf-proj-files-sheet-body">
            <div className="yf-proj-files-actions">
              <button
                type="button"
                className="yf-proj-action-btn is-gold"
                disabled={filesBusy}
                onClick={() => fileInputRef.current?.click()}
                data-testid="button-upload-project-file"
              >
                <Upload size={16} aria-hidden="true" />
                <span>{tr("رفع ملف أو صورة", "Importer un fichier", "Upload file or image")}</span>
              </button>
              <button
                type="button"
                className="yf-proj-action-btn"
                disabled={filesBusy}
                onClick={() => setNoteComposerOpen((prev) => !prev)}
                data-testid="button-add-project-note"
              >
                <Plus size={16} aria-hidden="true" />
                <span>{tr("إضافة ملاحظة نصية", "Ajouter une note", "Add text note")}</span>
              </button>
            </div>

            {filesError && (
              <p className="yf-proj-files-error" role="alert">
                {filesError}
              </p>
            )}

            {noteComposerOpen && (
              <form className="yf-proj-note-form" onSubmit={(e) => void handleAddTextNote(e)}>
                <input
                  type="text"
                  className="chat-dialog-input"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder={tr("عنوان الملاحظة (مثال: guidelines.md)", "Titre de la note (ex: guide.md)", "Note title (e.g. guidelines.md)")}
                />
                <textarea
                  rows={4}
                  className="yf-proj-textarea"
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder={tr("الصق النص أو المعرفة المرجعية هنا...", "Collez votre texte ou référence ici...", "Paste reference text or notes here...")}
                  required
                />
                <div className="chat-dialog-actions">
                  <button
                    type="button"
                    className="chat-edit-cancel"
                    onClick={() => setNoteComposerOpen(false)}
                  >
                    {tr("إلغاء", "Annuler", "Cancel")}
                  </button>
                  <button
                    type="submit"
                    className="chat-edit-save"
                    disabled={filesBusy || !noteContent.trim()}
                  >
                    {tr("حفظ الملاحظة", "Enregistrer", "Save note")}
                  </button>
                </div>
              </form>
            )}

            {activeProject.files.length === 0 ? (
              <div className="yf-proj-files-empty">
                <ImageIcon size={22} aria-hidden="true" />
                <p>
                  {tr(
                    "لا توجد ملفات معرفة بعد. الملفات المضافة هنا تُحقن تلقائياً في سياق النموذج لكل محادثة ضمن هذا المشروع.",
                    "Aucun fichier pour le moment. Les fichiers ajoutés ici sont injectés automatiquement dans chaque conversation de ce projet.",
                    "No knowledge files yet. Files added here are automatically injected into every conversation in this project.",
                  )}
                </p>
              </div>
            ) : (
              <div className="yf-proj-files-list">
                {activeProject.files.map((file) => (
                  <MemoProjectFileRow
                    key={file.id}
                    file={file}
                    deleteLabel={tr("حذف الملف", "Supprimer le fichier", "Delete file")}
                    onDelete={(id) => void handleDeleteProjectFile(id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </SmoothBottomSheet>

      {/* ==================== DELETE PROJECT CONFIRMATION ==================== */}
      {deleteConfirmId && (
        <div
          className="chat-modal-backdrop"
          role="dialog"
          aria-modal="true"
          dir={dir}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !deleteBusy) setDeleteConfirmId(null);
          }}
        >
          <div className="chat-dialog-card">
            <h2>{tr("حذف المشروع؟", "Supprimer le projet ?", "Delete project?")}</h2>
            <p className="yf-proj-confirm-desc">
              {tr(
                "سيتم حذف تعليمات المشروع وملفاته نهائياً. ستبقى محادثاتك محفوظة ولكن غير مرتبطة بهذا المشروع.",
                "Les instructions et fichiers du projet seront supprimés. Vos conversations resteront conservées mais détachées.",
                "Project instructions and files will be permanently deleted. Your conversations will remain saved but unlinked.",
              )}
            </p>
            <div className="chat-dialog-actions">
              <button
                type="button"
                className="chat-edit-cancel"
                disabled={deleteBusy}
                onClick={() => setDeleteConfirmId(null)}
              >
                {tr("إلغاء", "Annuler", "Cancel")}
              </button>
              <button
                type="button"
                className="chat-edit-save is-danger"
                disabled={deleteBusy}
                onClick={() => void handleConfirmDelete()}
              >
                {tr("حذف", "Supprimer", "Delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
