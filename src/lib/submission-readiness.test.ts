import { describe, expect, it } from "vitest";
import { getSubmissionReadiness, submissionBlocker, type SubmissionItem } from "./submission-readiness";

const item = (over: Partial<SubmissionItem> = {}): SubmissionItem => ({
  area: "Office 1",
  clientAreaId: "a1",
  photoRequired: true,
  minPhotoCount: 0,
  completedWithoutPhoto: false,
  isObsolete: false,
  cleanerPhotoCount: 1,
  ...over,
});
const blocker = (...items: SubmissionItem[]) => submissionBlocker(getSubmissionReadiness(items));

describe("submission readiness", () => {
  it("blocks on a required standard with no photo, even if marked done", () => {
    expect(blocker(item({ cleanerPhotoCount: 0, completedWithoutPhoto: true }))).toBe(
      "1 standard to go before you can submit"
    );
  });

  it("accepts an optional standard only once it's marked done or photographed", () => {
    const optional = { photoRequired: false, cleanerPhotoCount: 0 };
    expect(blocker(item(optional))).not.toBeNull();
    expect(blocker(item({ ...optional, completedWithoutPhoto: true }))).toBeNull();
    expect(blocker(item({ photoRequired: false }))).toBeNull();
  });

  it("enforces the area minimum across its standards, at the exact boundary", () => {
    expect(blocker(item({ minPhotoCount: 3 }), item({ minPhotoCount: 3 }))).toBe(
      "Office 1 needs 1 more photo before you can submit"
    );
    expect(blocker(item({ minPhotoCount: 3, cleanerPhotoCount: 2 }), item({ minPhotoCount: 3 }))).toBeNull();
  });

  it("still enforces the minimum when every standard was marked done without a photo", () => {
    expect(
      blocker(item({ minPhotoCount: 2, photoRequired: false, completedWithoutPhoto: true, cleanerPhotoCount: 0 }))
    ).toBe("Office 1 needs 2 more photos before you can submit");
  });

  it("doesn't let one area instance's photos cover another's", () => {
    expect(
      blocker(
        item({ minPhotoCount: 2, cleanerPhotoCount: 5 }),
        item({ clientAreaId: "a2", area: "Office 2", minPhotoCount: 2 })
      )
    ).toBe("Office 2 needs 1 more photo before you can submit");
  });

  it("ignores obsolete standards, including a wholly removed area's minimum", () => {
    expect(
      blocker(item(), item({ clientAreaId: "gone", isObsolete: true, cleanerPhotoCount: 0, minPhotoCount: 2 }))
    ).toBeNull();
  });

  it("doesn't count an obsolete standard's photos or totals", () => {
    const r = getSubmissionReadiness([
      item({ minPhotoCount: 2 }),
      item({ minPhotoCount: 9, isObsolete: true, cleanerPhotoCount: 5 }),
    ]);
    expect(r).toEqual({ done: 1, total: 1, left: 0, areasShort: [{ label: "Office 1", missing: 1 }] });
  });
});
