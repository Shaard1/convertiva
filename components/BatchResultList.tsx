import { useState } from "react";
import { CheckCircle2, Download, Files, X } from "lucide-react";
import { formatFileSize } from "@/lib/format";
import { ConvertedFile } from "@/types/converter";

type BatchResultListProps = {
  files: ConvertedFile[];
  onDownloadAll: () => Promise<void>;
  onRemove: (fileId: string) => void;
  retentionLabel: string;
};

export function BatchResultList({
  files,
  onDownloadAll,
  onRemove,
  retentionLabel,
}: BatchResultListProps) {
  const [archive, setArchive] = useState<"idle" | "busy" | "failed">("idle");

  async function downloadArchive() {
    setArchive("busy");
    try {
      await onDownloadAll();
      setArchive("idle");
    } catch {
      setArchive("failed");
    }
  }

  if (!files.length) {
    return null;
  }

  const heading = files.length === 1 ? "Your image is ready." : files.length + " images are ready.";

  return (
    <div className="rounded-[var(--radius-surface)] border bg-[var(--card-muted)] p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--background-secondary)] text-[var(--success)]">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
          <p role="status" className="text-lg font-semibold text-[var(--foreground)]">{heading}</p>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {formatFileSize(files.reduce((total, file) => total + file.size, 0))} total. New conversions appear here.
          </p>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            {retentionLabel}
          </p>
          </div>
        </div>
        {files.length > 1 ? (
          <button
            type="button"
            onClick={downloadArchive}
            disabled={archive === "busy"}
            aria-busy={archive === "busy"}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--primary)] bg-[var(--card)] px-4 py-3 text-sm font-semibold text-[var(--primary)] transition hover:bg-[var(--background-secondary)]"
          >
            <Files className="h-4 w-4" />
            {archive === "busy" ? "Preparing ZIP..." : "Download all as ZIP"}
          </button>
        ) : null}
      </div>

      {archive === "failed" && files.length > 1 && (
        <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
          Could not create the ZIP. Try again or download each image separately.
        </p>
      )}

      <div className="mt-5 space-y-3">
        {files.map((file) => (
          <div
            key={file.id}
            className="flex flex-col gap-4 rounded-[var(--radius-notice)] border bg-[var(--card)] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p title={file.fileName} className="break-all text-sm font-medium text-[var(--foreground)]">
                {file.fileName}
              </p>
              <p className="mt-2 text-xs text-[var(--muted-foreground)]">
                {formatFileSize(file.size)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
              <a
                href={file.downloadUrl}
                download={file.fileName}
                aria-label={files.length > 1 ? "Download " + file.fileName : "Download"}
                className="button-primary"
              >
                <Download className="h-4 w-4" />
                Download
              </a>
              <button
                type="button"
                disabled={archive === "busy"}
                onClick={() => onRemove(file.id)}
                aria-label={`Remove ${file.fileName} from downloads`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border bg-[var(--card)] px-4 py-2.5 text-sm font-medium text-[var(--muted-foreground)] transition hover:border-[var(--danger)] hover:text-[var(--danger)]"
              >
                <X className="h-4 w-4" />
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
