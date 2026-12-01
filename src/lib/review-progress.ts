/**
 * Supervisor sign-off rules, shared by the review screen and
 * finalizeCleaning(). Obsolete standards (no longer on the client's
 * list) need no verdict, but at least one live standard must be met.
 */
export interface ReviewProgress {
  total: number;
  marked: number;
  notMet: number;
  left: number;
  canFinalize: boolean;
}

export function getReviewProgress(items: { reviewStatus: string; isObsolete: boolean }[]): ReviewProgress {
  const active = items.filter((i) => !i.isObsolete);
  const met = active.filter((i) => i.reviewStatus === "met").length;
  const notMet = active.filter((i) => i.reviewStatus === "not_met").length;
  const total = active.length;
  return { total, marked: met + notMet, notMet, left: total - met - notMet, canFinalize: total > 0 && met === total };
}
