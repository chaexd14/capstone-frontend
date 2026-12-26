"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/feedback";
import { FormAlertNote } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import {
  Section,
  SectionDescription,
  SectionHeader,
  SectionTitle,
} from "@/components/ui/section";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  API_BASE_URL,
  ApiError,
  fetchApi,
  getAuthHeaders,
  parseApiErrorPayload,
} from "@/lib/api";
import { validateResumeFile } from "@/lib/validation";
import type {
  ApplicantProfileResume,
  ApplicantProfileResumeListResponse,
} from "@/types/account";

function formatFileSize(bytes: number) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatShortDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function ResumeLibrarySection() {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [resume, setResume] = useState<ApplicantProfileResume | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [retrying, setRetrying] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchResume = useCallback(async (silent = false) => {
    try {
      const data = await fetchApi<ApplicantProfileResumeListResponse>("/profile/resumes/", {
        cache: "no-store",
      });
      setResume(data.results?.[0] ?? null);
      setLoadError(null);
    } catch (error) {
      if (!silent) {
        setLoadError(
          error instanceof ApiError
            ? error.message
            : "We could not load your saved resume right now."
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void fetchResume(false);
    }, 0);
    return () => window.clearTimeout(initialLoad);
  }, [fetchResume]);

  const isInFlightParse =
    resume?.processing_status === "PENDING" || resume?.processing_status === "PROCESSING";

  useEffect(() => {
    if (!isInFlightParse) return;
    const timer = window.setInterval(() => {
      void fetchResume(true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isInFlightParse, fetchResume]);

  const uploadFile = async (picked: File, replaceExisting: boolean) => {
    setUploadError(null);
    const validationError = validateResumeFile(picked);
    if (validationError) {
      setUploadError(validationError);
      toast.warning("Invalid resume file", { description: validationError });
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("resume", picked);
      if (replaceExisting) {
        formData.append("replace", "true");
      }

      const authHeaders = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/profile/resumes/`, {
        method: "POST",
        headers: authHeaders,
        body: formData,
      });

      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        const parsed = parseApiErrorPayload(
          errPayload,
          "Could not save resume. Please check the file and try again."
        );
        setUploadError(parsed.message);
        toast.error(response.status === 409 ? "Already saved" : "Upload failed", {
          description: parsed.message,
        });
        return;
      }

      const saved: ApplicantProfileResume = await response.json();
      setResume(saved);
      toast.success(replaceExisting ? "Profile resume replaced" : "Resume saved to profile", {
        description:
          "Your resume is being analyzed so you can apply in one click and view matching roles.",
      });
    } catch {
      const msg = "Connection error while uploading your resume. Please try again.";
      setUploadError(msg);
      toast.error("Upload failed", { description: msg });
    } finally {
      setUploading(false);
      if (uploadInputRef.current) uploadInputRef.current.value = "";
      if (replaceInputRef.current) replaceInputRef.current.value = "";
    }
  };

  const handleRetry = async () => {
    if (!resume || retrying) return;
    setRetrying(true);
    try {
      const updated = await fetchApi<ApplicantProfileResume>(
        `/profile/resumes/${resume.id}/retry/`,
        { method: "POST" }
      );
      setResume(updated);
      toast.info("Re-analyzing resume", {
        description: "Your resume has been queued for processing.",
      });
    } catch (error) {
      toast.error("Retry failed", {
        description: error instanceof ApiError ? error.message : "Please try again.",
      });
    } finally {
      setRetrying(false);
    }
  };

  const handleDownload = async () => {
    if (!resume || downloading) return;
    setDownloading(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/profile/resumes/${resume.id}/download/`, {
        headers,
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const parsed = parseApiErrorPayload(errData, "Could not download resume.");
        throw new Error(parsed.message);
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = resume.original_filename || "resume.pdf";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      toast.error("Download unavailable", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setDownloading(false);
    }
  };

  const confirmDelete = async () => {
    if (!resume || deleting) return;
    setDeleting(true);
    try {
      await fetchApi(`/profile/resumes/${resume.id}/`, { method: "DELETE" });
      setResume(null);
      setUploadError(null);
      setConfirmRemoveOpen(false);
      toast.success("Resume removed", {
        description:
          "Removed from your profile. Previously submitted applications keep their original copy.",
      });
    } catch (error) {
      toast.error("Could not remove resume", {
        description: error instanceof ApiError ? error.message : "Please try again.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const isFailed = resume?.processing_status === "FAILED";

  return (
    <Section id="resumes" aria-labelledby="my-resume-title" className="scroll-mt-24">
      <SectionHeader>
        <div>
          <SectionTitle id="my-resume-title">My Resume</SectionTitle>
          <SectionDescription>
            Save your resume once to apply in one click and unlock personalized job recommendations.
          </SectionDescription>
        </div>
      </SectionHeader>

      {loading ? (
        <Skeleton className="h-24 w-full rounded-xl" aria-label="Loading saved resume" />
      ) : loadError ? (
        <ErrorState
          title="Saved resume unavailable"
          description={loadError}
          onAction={() => {
            setLoading(true);
            void fetchResume(false);
          }}
        />
      ) : (
        <div className="space-y-4">
          {uploadError ? (
            <FormAlertNote
              variant="error"
              title="Resume could not be saved"
              description={uploadError}
              onDismiss={() => setUploadError(null)}
            />
          ) : null}

          {resume ? (
            <div className="rounded-xl border border-border bg-muted/35 p-4 sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                    <FileText className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-foreground">
                        {resume.original_filename}
                      </p>
                      {isInFlightParse ? (
                        <StatusBadge status="processing" dot>
                          Analyzing…
                        </StatusBadge>
                      ) : isFailed ? (
                        <StatusBadge status="danger" dot>
                          Processing failed
                        </StatusBadge>
                      ) : (
                        <StatusBadge status="success" dot>
                          Ready
                        </StatusBadge>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatFileSize(resume.file_size)}
                      {resume.uploaded_at ? ` · Updated ${formatShortDate(resume.uploaded_at)}` : ""}
                      {resume.processing_status === "COMPLETED" && resume.extracted_skills_count > 0
                        ? ` · ${resume.extracted_skills_count} skills indexed`
                        : ""}
                    </p>
                    {isFailed ? (
                      <p className="flex items-center gap-1.5 text-xs text-destructive">
                        <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                        Could not verify or parse this file. Retry or replace with a clean PDF/DOCX.
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <Input
                    ref={replaceInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt"
                    className="sr-only"
                    aria-label="Replace saved resume file"
                    disabled={uploading}
                    onChange={(e) => {
                      const picked = e.target.files?.[0];
                      if (picked) void uploadFile(picked, true);
                    }}
                  />
                  {isFailed ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={retrying || uploading}
                      onClick={() => void handleRetry()}
                    >
                      {retrying ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                      )}
                      Retry
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploading}
                    onClick={() => replaceInputRef.current?.click()}
                  >
                    {uploading ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <UploadCloud className="size-3.5" aria-hidden="true" />
                    )}
                    {uploading ? "Replacing…" : "Replace resume"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={downloading || isFailed || uploading}
                    onClick={() => void handleDownload()}
                    aria-label="Download saved resume"
                  >
                    {downloading ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="size-3.5" aria-hidden="true" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={uploading || deleting}
                    onClick={() => setConfirmRemoveOpen(true)}
                    aria-label="Remove saved resume"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped && !uploading) void uploadFile(dropped, false);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-7 text-center transition ${
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-border bg-muted/20 hover:border-primary/60 hover:bg-muted/35"
              }`}
            >
              <Input
                ref={uploadInputRef}
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked && !uploading) void uploadFile(picked, false);
                }}
                className="sr-only"
                aria-label="Upload resume to save to your profile"
                disabled={uploading}
              />
              {uploading ? (
                <>
                  <Loader2 className="mb-2 size-7 animate-spin text-primary" aria-hidden="true" />
                  <p className="text-sm font-semibold text-foreground">Saving your resume…</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Uploading and queuing qualification analysis
                  </p>
                </>
              ) : (
                <>
                  <UploadCloud className="mb-2 size-7 text-muted-foreground" aria-hidden="true" />
                  <p className="text-sm font-semibold text-foreground">
                    Click or drag your resume here to save it to your profile
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Digital PDF, DOCX, or TXT up to 10MB · Pre-analyzed once for faster applications
                  </p>
                </>
              )}
            </label>
          )}
        </div>
      )}

      <AlertDialog
        open={confirmRemoveOpen}
        onOpenChange={(open) => !open && !deleting && setConfirmRemoveOpen(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove saved resume?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes <strong>{resume?.original_filename}</strong> from your profile. Any job
              applications you already submitted with this resume will keep their original copy for
              recruiters.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {deleting ? "Removing…" : "Remove resume"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}
