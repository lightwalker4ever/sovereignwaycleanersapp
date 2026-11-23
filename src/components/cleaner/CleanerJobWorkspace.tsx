"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, Check, Loader2, LogOut, MessageSquarePlus, PlayCircle, Send, MapPin, X } from "lucide-react";
import { googleMapsUrl } from "@/lib/maps";
import { signOut } from "@/app/(dashboard)/actions";
import { StatusPill } from "@/components/ui/StatusPill";
import { PhotoTile } from "@/components/ui/PhotoTile";
import { Textarea } from "@/components/ui/textarea";
import { toDisplayCleaningStatus } from "@/lib/cleaning-status";
import { compressImage } from "@/lib/image-compress";
import {
  startCleaning,
  uploadCleaningPhoto,
  deleteCleaningPhoto,
  submitForReview,
  setStandardCompletedWithoutPhoto,
} from "@/app/(dashboard)/dashboard/cleaner/actions";
import type { CleaningDetailForParty, CleaningChecklistItem } from "@/lib/cleanings";

function formatTimeRange(scheduledAt: string, endsAt: string | null): string {
  const start = new Date(scheduledAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (!endsAt) return start;
  const end = new Date(endsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${start}–${end}`;
}

export function CleanerJobWorkspace({ cleaning }: { cleaning: CleaningDetailForParty }) {
  const router = useRouter();
  const [items, setItems] = useState<CleaningChecklistItem[]>(cleaning.checklist);
  const [status, setStatus] = useState(cleaning.status);
  // Re-sync local state after router.refresh() (start job / photo upload /
  // submit) hands us a new `cleaning` prop -- see ReviewWorkspace for why
  // this must happen during render, not in an effect.
  const [synced, setSynced] = useState(cleaning);
  if (cleaning !== synced) {
    setSynced(cleaning);
    setItems(cleaning.checklist);
    setStatus(cleaning.status);
  }

  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, startUploading] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleting] = useTransition();
  const [startError, setStartError] = useState<string | null>(null);
  const [isStarting, startStarting] = useTransition();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, startSubmitting] = useTransition();
  const [markError, setMarkError] = useState<string | null>(null);
  const [isMarking, startMarking] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // null = no manual override, follow the default "first not-yet-done
  // item" wizard flow; "" = explicitly collapsed everything; an id =
  // that item forced open -- lets a cleaner reopen an already-
  // photographed item to review it or add another photo, while a
  // fresh photo upload still auto-advances to the next undone item.
  const [manualOpenId, setManualOpenId] = useState<string | null>(null);

  const editable = status === "in_progress";
  const notStarted = status === "assigned";
  const hasNotMet = items.some((i) => i.reviewStatus === "not_met");
  const displayStatus = toDisplayCleaningStatus(status, hasNotMet, cleaning.scheduledAt, cleaning.startedAt);

  const cleanerPhotosFor = (item: CleaningChecklistItem) => item.photos.filter((p) => p.authorRole === "cleaner");
  const hasPhoto = (item: CleaningChecklistItem) => cleanerPhotosFor(item).length > 0;
  // A photo always counts as done regardless of photoRequired; an item
  // that doesn't require one can also be finished via "mark done, no
  // photo needed" (completedWithoutPhoto).
  const isDone = (item: CleaningChecklistItem) => hasPhoto(item) || (!item.photoRequired && item.completedWithoutPhoto);
  const doneCount = items.filter(isDone).length;
  const firstUndoneId = items.find((i) => !isDone(i))?.id ?? null;
  const openId = editable ? (manualOpenId === null ? firstUndoneId : manualOpenId || null) : null;

  // Grouped by clientAreaId (falling back to the area label for rows
  // from before that column existed) so a client with "Office 1" and
  // "Office 2" tracks each instance's own photo minimum separately.
  const areaGroups = new Map<string, { label: string; have: number; min: number }>();
  for (const item of items) {
    const key = item.clientAreaId ?? `label:${item.area ?? ""}`;
    const g = areaGroups.get(key) ?? { label: item.area || "This area", have: 0, min: item.minPhotoCount };
    g.have += cleanerPhotosFor(item).length;
    areaGroups.set(key, g);
  }
  const areasShort = [...areaGroups.values()].filter((g) => g.have < g.min);

  const ready = items.length > 0 && doneCount === items.length && areasShort.length === 0;

  function toggleItem(itemId: string) {
    setManualOpenId(openId === itemId ? "" : itemId);
  }

  function handleMarkWithoutPhoto(itemId: string, value: boolean) {
    setMarkError(null);
    startMarking(async () => {
      try {
        await setStandardCompletedWithoutPhoto(itemId, value);
        setManualOpenId(value ? null : itemId);
        router.refresh();
      } catch (e) {
        setMarkError(e instanceof Error ? e.message : "Failed to update");
      }
    });
  }

  function handleTakePhoto() {
    fileInputRef.current?.click();
  }

  function handleFileChosen(file: File) {
    // Only the currently-open item's "Take photo" button is ever visible,
    // so the open item is unambiguously the target -- no need to track
    // which button was clicked.
    const standardId = openId;
    if (!standardId) return;
    setUploadError(null);
    const comment = noteOpenId === standardId ? noteDraft.trim() : "";
    startUploading(async () => {
      const compressed = await compressImage(file);
      const formData = new FormData();
      formData.append("cleaningStandardId", standardId);
      formData.append("file", compressed);
      if (comment) {
        formData.append("comment", comment);
      }
      const result = await uploadCleaningPhoto(null, formData);
      if (result?.success) {
        setNoteOpenId(null);
        setNoteDraft("");
        // Back to the default wizard flow -- if this was the last
        // photo an item needed, this lets the next undone item open
        // automatically rather than staying pinned on the one just
        // finished.
        setManualOpenId(null);
        router.refresh();
      } else {
        setUploadError(result?.error ?? "Failed to upload photo");
      }
    });
  }

  function handleDeletePhoto(photoId: string) {
    setDeleteError(null);
    startDeleting(async () => {
      try {
        await deleteCleaningPhoto(photoId);
        router.refresh();
      } catch (e) {
        setDeleteError(e instanceof Error ? e.message : "Failed to delete photo");
      }
    });
  }

  function handleStart() {
    setStartError(null);
    startStarting(async () => {
      try {
        await startCleaning(cleaning.id);
        router.refresh();
      } catch (e) {
        setStartError(e instanceof Error ? e.message : "Failed to start job");
      }
    });
  }

  function handleSubmit() {
    setSubmitError(null);
    startSubmitting(async () => {
      try {
        await submitForReview(cleaning.id);
        router.push("/dashboard/cleaner");
      } catch (e) {
        setSubmitError(e instanceof Error ? e.message : "Failed to submit");
      }
    });
  }

  const left = items.length - doneCount;

  return (
    <div className="flex min-h-dvh flex-col bg-dash-bg font-sans text-dash-ink">
      <header className="flex flex-col gap-2.5 border-b border-dash-border bg-dash-surface px-2 py-3.5">
        <div className="flex items-center gap-1.5">
          <Link
            href="/dashboard/cleaner"
            aria-label="Back to Today"
            className="flex h-11 w-11 shrink-0 items-center justify-center text-dash-ink"
          >
            <ArrowLeft size={22} aria-hidden="true" />
          </Link>
          <div className="flex flex-1 flex-col">
            <h1 className="text-lg font-extrabold">{cleaning.clientName || "Unnamed client"}</h1>
            <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-dash-muted">
              <span>
                {cleaning.clientAddress || "No address on file"} &middot; {formatTimeRange(cleaning.scheduledAt, cleaning.endsAt)}
              </span>
              {cleaning.clientAddress && (
                <a
                  href={googleMapsUrl(cleaning.clientAddress)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-bold text-dash-brand-700"
                >
                  <MapPin size={13} aria-hidden="true" /> Directions
                </a>
              )}
            </span>
          </div>
          <StatusPill status={displayStatus} className="shrink-0" />
          <form action={signOut}>
            <button
              type="submit"
              aria-label="Sign out"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dash-border bg-dash-surface text-dash-ink-2"
            >
              <LogOut size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </form>
        </div>
        <div className="px-1.5">
          <div className="h-2 overflow-hidden rounded-full bg-dash-track">
            <div
              className="h-full bg-dash-brand-700"
              style={{ width: `${items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0}%` }}
            />
          </div>
          <div className="mt-1.5 text-[13px] font-semibold text-dash-ink-2">
            {doneCount} of {items.length} standards photographed
          </div>
        </div>
      </header>

      {cleaning.notes && (
        <div className="mx-4 mt-3 rounded-xl border border-[#F3DC9E] bg-[#FFF8E6] px-3 py-2.5 text-[13px] text-[#5C4300]">
          <strong>Note from the office:</strong> {cleaning.notes}
        </div>
      )}

      {notStarted && (
        <div className="mx-4 mt-3 rounded-xl border border-dash-border bg-dash-surface px-3 py-2.5 text-[13px] text-dash-ink-2">
          Start this job when you arrive to begin photographing each standard.
        </div>
      )}

      <ol className="flex flex-1 list-none flex-col gap-2.5 px-4 py-3">
        {items.map((item, idx) => {
          const done = isDone(item);
          const isOpen = item.id === openId;
          const photos = cleanerPhotosFor(item);
          return (
            <li
              key={item.id}
              className="rounded-2xl bg-dash-surface p-3.5"
              style={
                isOpen
                  ? { border: "2px solid var(--color-dash-brand-700)", boxShadow: "0 6px 18px rgba(15,59,38,0.10)" }
                  : { border: "1px solid var(--color-dash-border)" }
              }
            >
              <div
                role={editable ? "button" : undefined}
                tabIndex={editable ? 0 : undefined}
                onClick={editable ? () => toggleItem(item.id) : undefined}
                onKeyDown={
                  editable
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleItem(item.id);
                        }
                      }
                    : undefined
                }
                className="flex items-center gap-3"
                style={editable ? { cursor: "pointer" } : undefined}
              >
                <span
                  className="flex size-[30px] flex-none items-center justify-center rounded-full text-sm font-extrabold"
                  style={
                    done
                      ? { background: "var(--color-dash-brand-700)", color: "#fff" }
                      : isOpen
                        ? { background: "var(--color-dash-ink)", color: "#fff" }
                        : { background: "#fff", color: "var(--color-dash-muted)", border: "1.5px solid var(--color-dash-input-border)" }
                  }
                >
                  {done ? <Check size={16} /> : idx + 1}
                </span>
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-bold">{item.title}</span>
                  <span className="text-xs text-dash-muted">
                    {done
                      ? photos.length > 0
                        ? `Photographed${photos.length > 1 ? ` · ${photos.length} photos` : ""}`
                        : "Marked done · no photo needed"
                      : isOpen
                        ? `${item.area || "General"} · up next`
                        : item.area || "General"}
                  </span>
                </span>
                {photos.length > 0 && (
                  <span className="relative h-12 w-12 shrink-0">
                    <PhotoTile signedUrl={photos[0]?.signedUrl} square />
                    {photos.length > 1 && (
                      <span className="absolute -right-1.5 -bottom-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-dash-ink px-1 text-[10px] font-bold text-white">
                        +{photos.length - 1}
                      </span>
                    )}
                  </span>
                )}
              </div>

              {isOpen && (
                <div className="mt-3 flex flex-col gap-2.5">
                  {item.description && <p className="text-sm text-dash-ink-2">{item.description}</p>}
                  {photos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {photos.map((photo) => (
                        <div key={photo.id} className="relative">
                          <PhotoTile signedUrl={photo.signedUrl} square />
                          <button
                            type="button"
                            onClick={() => handleDeletePhoto(photo.id)}
                            disabled={isDeleting}
                            aria-label="Delete photo"
                            className="absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white disabled:opacity-60"
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={handleTakePhoto}
                    className="flex h-14 items-center justify-center gap-2.5 rounded-[14px] bg-dash-brand-700 text-base font-extrabold text-white"
                  >
                    {isUploading ? <Loader2 size={22} className="animate-spin" /> : <Camera size={22} aria-hidden="true" />}
                    {photos.length > 0 ? "Take another photo" : "Take photo"}
                  </button>
                  {!item.photoRequired && photos.length === 0 && (
                    <button
                      type="button"
                      disabled={isMarking}
                      onClick={() => handleMarkWithoutPhoto(item.id, !item.completedWithoutPhoto)}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dash-input-border bg-white text-sm font-semibold"
                    >
                      {isMarking && <Loader2 size={16} className="animate-spin" />}
                      {item.completedWithoutPhoto ? "Undo -- needs a photo after all" : "No photo needed -- mark as done"}
                    </button>
                  )}
                  {markError && <p className="text-sm text-dash-danger">{markError}</p>}
                  <button
                    type="button"
                    onClick={() => setNoteOpenId(noteOpenId === item.id ? null : item.id)}
                    className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dash-input-border bg-white text-sm font-semibold"
                  >
                    <MessageSquarePlus size={16} aria-hidden="true" />
                    {noteOpenId === item.id ? "Note added to next photo" : "Add a note"}
                  </button>
                  {noteOpenId === item.id && (
                    <Textarea
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="e.g. Couldn't move the wardrobe, cleaned around it."
                      className="resize-y rounded-[10px] border-dash-input-border"
                    />
                  )}
                  {uploadError && <p className="text-sm text-dash-danger">{uploadError}</p>}
                  {deleteError && <p className="text-sm text-dash-danger">{deleteError}</p>}
                </div>
              )}
            </li>
          );
        })}
        {items.length === 0 && <p className="py-6 text-center text-sm text-dash-muted">No checklist items.</p>}
      </ol>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileChosen(file);
          e.target.value = "";
        }}
      />

      <footer className="flex flex-col gap-1.5 border-t border-dash-border bg-dash-surface px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+14px)]">
        {notStarted ? (
          <>
            <button
              type="button"
              disabled={isStarting}
              onClick={handleStart}
              className="flex h-[54px] items-center justify-center gap-2 rounded-[14px] bg-dash-brand-700 text-base font-extrabold text-white"
            >
              {isStarting ? <Loader2 size={20} className="animate-spin" /> : <PlayCircle size={20} aria-hidden="true" />}
              Start job
            </button>
            {startError && <p className="text-center text-sm text-dash-danger">{startError}</p>}
          </>
        ) : editable ? (
          <>
            <button
              type="button"
              disabled={!ready || isSubmitting}
              onClick={handleSubmit}
              className="flex h-[54px] items-center justify-center gap-2 rounded-[14px] text-base font-extrabold"
              style={
                ready
                  ? { background: "var(--color-dash-brand-700)", color: "#fff", border: 0, cursor: "pointer" }
                  : { background: "var(--color-dash-track)", color: "#6B7670", border: 0, cursor: "not-allowed" }
              }
            >
              {isSubmitting ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} aria-hidden="true" />}
              Submit for review
            </button>
            <span className="text-center text-xs text-dash-muted">
              {submitError ??
                (ready
                  ? `${cleaning.supervisorName || "Your supervisor"} will be notified`
                  : left > 0
                    ? `${left} standard${left === 1 ? "" : "s"} to go before you can submit`
                    : `${areasShort[0]?.label ?? "An area"} needs ${areasShort[0] ? areasShort[0].min - areasShort[0].have : 0} more photo${areasShort[0] && areasShort[0].min - areasShort[0].have === 1 ? "" : "s"}`)}
            </span>
          </>
        ) : (
          <span className="text-center text-sm text-dash-muted">
            {status === "in_review" ? "Submitted — waiting for review." : "This job is complete."}
          </span>
        )}
      </footer>
    </div>
  );
}
