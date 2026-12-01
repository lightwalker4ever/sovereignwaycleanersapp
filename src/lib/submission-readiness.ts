/**
 * The rules for when a cleaner can submit a job for review, shared by
 * the job screen (to gate the button) and submitForReview() (to enforce
 * it) so the two can't drift apart. Pure, so it's safe in both.
 */
export interface SubmissionItem {
  area: string | null;
  clientAreaId: string | null;
  photoRequired: boolean;
  minPhotoCount: number;
  completedWithoutPhoto: boolean;
  isObsolete: boolean;
  cleanerPhotoCount: number;
}

/** A photo always counts as done; an item that doesn't require one can
 *  also be marked done without it. */
export function isItemDone(
  item: Pick<SubmissionItem, "photoRequired" | "completedWithoutPhoto" | "cleanerPhotoCount">
): boolean {
  return item.cleanerPhotoCount > 0 || (!item.photoRequired && item.completedWithoutPhoto);
}

export interface SubmissionReadiness {
  done: number;
  total: number;
  left: number;
  areasShort: { label: string; missing: number }[];
}

/** Obsolete standards (no longer on the client's list) are ignored
 *  entirely: they neither block submission nor contribute photos. */
export function getSubmissionReadiness(items: SubmissionItem[]): SubmissionReadiness {
  const active = items.filter((i) => !i.isObsolete);
  const done = active.filter(isItemDone).length;

  // Grouped by area instance, falling back to the label for rows from
  // before client_area_id existed, so "Office 1" and "Office 2" each
  // have to meet their own minimum.
  const areas = new Map<string, { label: string; have: number; min: number }>();
  for (const item of active) {
    const key = item.clientAreaId ?? `label:${item.area ?? ""}`;
    const g = areas.get(key) ?? { label: item.area || "This area", have: 0, min: 0 };
    g.have += item.cleanerPhotoCount;
    g.min = Math.max(g.min, item.minPhotoCount);
    areas.set(key, g);
  }

  return {
    done,
    total: active.length,
    left: active.length - done,
    areasShort: [...areas.values()]
      .filter((g) => g.have < g.min)
      .map((g) => ({ label: g.label, missing: g.min - g.have })),
  };
}

/** Why the job can't be submitted yet, or null if it can. */
export function submissionBlocker({ left, areasShort }: SubmissionReadiness): string | null {
  if (left > 0) return `${left} standard${left === 1 ? "" : "s"} to go before you can submit`;
  if (areasShort.length > 0) {
    const { label, missing } = areasShort[0];
    return `${label} needs ${missing} more photo${missing === 1 ? "" : "s"} before you can submit`;
  }
  return null;
}
