import { memo, useCallback } from "react";
import { Check, FolderKanban, FolderX, Plus } from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import type { ProjectRecord } from "@/lib/projectsStore";

export type ProjectPickerSheetProps = {
  open: boolean;
  dir: "rtl" | "ltr";
  locale: string;
  projects: ProjectRecord[];
  currentProjectId: string | null;
  onClose: () => void;
  onSelect: (project: ProjectRecord | null) => void;
  onCreateNew: () => void;
};

type PickerRowProps = {
  project: ProjectRecord;
  selected: boolean;
  filesLabel: string;
  onSelect: (project: ProjectRecord) => void;
};

const MemoPickerRow = memo(function MemoPickerRow({
  project,
  selected,
  filesLabel,
  onSelect,
}: PickerRowProps) {
  return (
    <button
      type="button"
      className={`yf-proj-picker-row ${selected ? "is-selected" : ""}`}
      onClick={() => onSelect(project)}
      role="radio"
      aria-checked={selected}
      data-testid={`project-picker-item-${project.id}`}
    >
      <FolderKanban size={18} aria-hidden="true" />
      <span className="yf-proj-picker-row-main">
        <strong dir="auto">{project.name}</strong>
        <small dir="auto">
          {project.description
            ? project.description
            : `${project.files.length} ${filesLabel}`}
        </small>
      </span>
      {selected && (
        <Check size={18} className="yf-proj-picker-check" aria-hidden="true" />
      )}
    </button>
  );
});

export default function ProjectPickerSheet({
  open,
  dir,
  locale,
  projects,
  currentProjectId,
  onClose,
  onSelect,
  onCreateNew,
}: ProjectPickerSheetProps) {
  const normLocale = locale.toLowerCase();
  const isAr = normLocale.startsWith("ar");
  const isFr = normLocale.startsWith("fr");
  const tr = useCallback(
    (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr],
  );

  const handlePick = useCallback(
    (project: ProjectRecord | null) => {
      onSelect(project);
      onClose();
    },
    [onSelect, onClose],
  );

  return (
    <SmoothBottomSheet
      open={open}
      title={tr("إضافة إلى مشروع", "Ajouter au projet", "Add to project")}
      dir={dir}
      locale={locale}
      testId="chat-project-picker-sheet"
      onClose={onClose}
    >
      <div className="yf-proj-picker-list" role="radiogroup">
        <button
          type="button"
          className={`yf-proj-picker-row ${!currentProjectId ? "is-selected" : ""}`}
          onClick={() => handlePick(null)}
          role="radio"
          aria-checked={!currentProjectId}
          data-testid="project-picker-none"
        >
          <FolderX size={18} aria-hidden="true" />
          <span className="yf-proj-picker-row-main">
            <strong>{tr("بدون مشروع", "Aucun projet", "None")}</strong>
            <small>
              {tr(
                "محادثة عادية بدون سياق مشروع",
                "Conversation standard sans contexte de projet",
                "Regular conversation without project context",
              )}
            </small>
          </span>
          {!currentProjectId && (
            <Check size={18} className="yf-proj-picker-check" aria-hidden="true" />
          )}
        </button>

        {projects.map((proj) => (
          <MemoPickerRow
            key={proj.id}
            project={proj}
            selected={proj.id === currentProjectId}
            filesLabel={tr("ملفات", "fichiers", "files")}
            onSelect={handlePick}
          />
        ))}

        <button
          type="button"
          className="yf-proj-picker-row is-create"
          onClick={() => {
            onClose();
            onCreateNew();
          }}
          data-testid="project-picker-create"
        >
          <Plus size={18} aria-hidden="true" />
          <span>{tr("إنشاء مشروع جديد", "Créer un nouveau projet", "Create new project")}</span>
        </button>
      </div>
    </SmoothBottomSheet>
  );
}
