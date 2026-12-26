"use client";

import React, { useId, useRef, useState } from "react";
import {
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormAlertNote } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { API_BASE_URL, getAuthHeaders, parseApiErrorPayload } from "@/lib/api";
import { cn } from "@/lib/utils";
import { validateResumeFile } from "@/lib/validation";
import type { ApplicantProfileResume } from "@/types/account";

interface ResumeOnboardingModalProps {
  isOpen: boolean;
  userFirstName?: string;
  onSkip: () => void;
  onUploaded: (resume: ApplicantProfileResume) => void;
}

function formatFileSize(bytes: number) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ResumeOnboardingModal({
  isOpen,
  userFirstName,
  onSkip,
  onUploaded,
}: ResumeOnboardingModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const labelInputId = useId();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [resumeLabel, setResumeLabel] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFilePick = (picked: File | null) => {
    setUploadError(null);
    if (!picked) {
      setSelectedFile(null);
      return;
    }
    const validationError = validateResumeFile(picked);
    if (validationError) {
      setSelectedFile(null);
      setUploadError(validationError);
      return;
    }
    setSelectedFile(picked);
    const stem = picked.name.replace(/\.[^.]+$/, "").trim();
    setResumeLabel((prev) => (prev.trim() ? prev : stem.slice(0, 120)));
  };

  const handleClearFile = () => {
    setSelectedFile(null);
    setResumeLabel("");
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedFile || uploading) return;

    setUploading(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append("resume", selectedFile);
      const trimmedLabel = resumeLabel.trim();
      if (trimmedLabel) {
        formData.append("label", trimmedLabel);
      }
      formData.append("is_default", "true");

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
          "Could not save your resume. Please check the file and try again."
        );
        setUploadError(parsed.message);
        return;
      }

      const saved: ApplicantProfileResume = await response.json();
      toast.success("Resume uploaded", {
        description:
          "We’re analyzing your qualifications now to rank matching open roles.",
      });
      onUploaded(saved);
    } catch {
      setUploadError(
        "Connection error while uploading your resume. Please try again."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (!open && !uploading) {
      onSkip();
    }
  };

  const cleanFirstName = (userFirstName || "").trim();
  const heading = cleanFirstName
    ? `Welcome to TalentMatch, ${cleanFirstName}`
    : "Welcome to TalentMatch";

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="space-y-2 text-left">
          <div className="inline-flex size-10 items-center justify-center rounded-xl bg-secondary text-primary">
            <Sparkles className="size-5" aria-hidden="true" />
          </div>
          <DialogTitle className="text-xl font-bold tracking-tight">
            {heading}
          </DialogTitle>
          <DialogDescription className="text-sm leading-6">
            Would you like to upload your resume now? We’ll match your
            qualifications to open roles in your Recommended tab and save it for
            one-click applications.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleUpload} className="space-y-4">
          {uploadError ? (
            <FormAlertNote
              variant="error"
              title="Upload issue"
              description={uploadError}
            />
          ) : null}

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className="sr-only"
            aria-label="Choose a resume file"
            onChange={(event) => handleFilePick(event.target.files?.[0] ?? null)}
          />

          {selectedFile ? (
            <div className="rounded-xl border border-border bg-muted/40 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                    <FileText className="size-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(selectedFile.size)}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove selected file"
                  disabled={uploading}
                  onClick={handleClearFile}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : (
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                handleFilePick(event.dataTransfer.files?.[0] ?? null);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50 hover:bg-muted/40"
              )}
            >
              <div className="grid size-11 place-items-center rounded-xl bg-secondary text-primary">
                <UploadCloud className="size-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Drop your resume here, or click to browse
                </p>
                <p className="text-xs text-muted-foreground">
                  PDF, DOCX, or TXT up to 10 MB
                </p>
              </div>
            </div>
          )}

          {selectedFile ? (
            <div className="space-y-1.5">
              <Label htmlFor={labelInputId} className="text-sm font-medium">
                Resume label <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={labelInputId}
                value={resumeLabel}
                onChange={(event) => setResumeLabel(event.target.value)}
                maxLength={120}
                placeholder="e.g., Full-Stack Engineer Resume"
                disabled={uploading}
              />
            </div>
          ) : null}

          <div className="flex items-start gap-2.5 rounded-xl bg-muted/50 px-3.5 py-2.5 text-xs leading-5 text-muted-foreground">
            <ShieldCheck
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <p>
              Personal identifiers are redacted before automated qualification
              matching. You can replace or delete your saved resume anytime in
              Account Settings.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              disabled={uploading}
              onClick={onSkip}
            >
              Skip for now
            </Button>
            <Button
              type="submit"
              disabled={!selectedFile || uploading}
            >
              {uploading ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  <span>Uploading…</span>
                </>
              ) : (
                <>
                  <UploadCloud aria-hidden="true" />
                  <span>Upload &amp; See Matches</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
