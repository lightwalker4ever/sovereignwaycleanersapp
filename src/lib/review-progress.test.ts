import { describe, expect, it } from "vitest";
import { getReviewProgress } from "./review-progress";

const item = (reviewStatus: string, isObsolete = false) => ({ reviewStatus, isObsolete });

describe("getReviewProgress", () => {
  it("can finalize only when every live standard is met", () => {
    expect(getReviewProgress([item("met"), item("met")]).canFinalize).toBe(true);
    expect(getReviewProgress([item("met"), item("pending")]).canFinalize).toBe(false);
    expect(getReviewProgress([item("met"), item("not_met")]).canFinalize).toBe(false);
  });

  it("ignores obsolete standards whatever their verdict", () => {
    const p = getReviewProgress([item("met"), item("pending", true), item("not_met", true)]);
    expect(p).toEqual({ total: 1, marked: 1, notMet: 0, left: 0, canFinalize: true });
  });

  it("can't finalize with nothing live to check", () => {
    expect(getReviewProgress([]).canFinalize).toBe(false);
    expect(getReviewProgress([item("met", true)]).canFinalize).toBe(false);
  });
});
