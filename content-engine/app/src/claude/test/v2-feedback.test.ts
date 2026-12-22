import { describe, expect, test } from "vitest";
import { calibration, editDiff, editRows, tagRow, verdictRow, type FeedbackRow } from "../v2/feedback";

const base = { itemId: "i1", passNo: 2, assetClass: "blog:seo", editor: "" };

describe("what an editor's taps become", () => {
  test("a verdict carries its reasons and the reviewers' score, under a placeholder name", () => {
    const r = verdictRow({ ...base, verdict: "minor", reasons: ["Off voice", "Wrong fact"], score: 91 });
    expect(r).toMatchObject({ item_id: "i1", pass_no: 2, criterion_id: "editor-verdict", editor_verdict: "minor", engine_score: 91, editor: "Editor" });
    expect(r.note).toBe("Editor verdict: Minor edits. Reasons: Off voice, Wrong fact. The reviewers had scored this pass 91/100.");
    expect(verdictRow({ ...base, verdict: "publish", reasons: [], score: null }).engine_score).toBeUndefined();
  });
  test("a tag needs a selected passage", () => {
    expect(tagRow({ ...base, tag: "Too technical", selection: "  " })).toBeNull();
    expect(tagRow({ ...base, tag: "Too technical", selection: "SIEM" })).toBeNull();
    const r = tagRow({ ...base, tag: "Too technical", selection: "Correlate   the SIEM\nalerts with EDR telemetry." })!;
    expect(r.criterion_id).toBe("tag:too-technical");
    expect(r.note).toBe('Editor tagged this passage "Too technical": "Correlate the SIEM alerts with EDR telemetry."');
  });
});

describe("edits are read without a form", () => {
  const before = "# Title\n\nAI takes the repetitive work in a security team. Judgment stays with people who know the business. This sentence adds nothing of any value here.\n\n## Next\n\nStart with networking basics and log reading.";
  test("a rewritten sentence is paired with what replaced it, and a cut is recorded as a cut", () => {
    const after = before.replace("Judgment stays with people who know the business.", "Judgment stays with you, because you know the business.").replace(" This sentence adds nothing of any value here.", "");
    expect(editDiff(before, after)).toEqual([
      { before: "Judgment stays with people who know the business.", after: "Judgment stays with you, because you know the business." },
      { before: "This sentence adds nothing of any value here.", after: "" },
    ]);
    const rows = editRows({ ...base, before, after });
    expect(rows.map((r) => r.criterion_id)).toEqual(["editor-edit", "editor-edit"]);
    expect(rows[1]!.note).toContain("Editor cut this sentence");
  });
  test("unchanged text and heading or byline changes yield nothing", () => {
    expect(editDiff(before, before)).toEqual([]);
    expect(editDiff(before, before.replace("# Title", "# Title\n\n**By A | Reviewed by B | Updated: 2026**").replace("## Next", "## What Next"))).toEqual([]);
  });
});

describe("reviewers against editors", () => {
  const v = (editor_verdict: any, engine_score: number): FeedbackRow => ({ item_id: "x", pass_no: 1, criterion_id: "editor-verdict", editor_verdict, engine_score });
  test("counts toward twelve and reports the gap", () => {
    expect(calibration([]).line).toContain("0 of 12");
    const c = calibration([v("minor", 92), v("major", 84), v("publish", 96)]);
    expect(c.gap).toBe(7);
    expect(c.line).toContain("7 points above editors");
    expect(c.line).not.toContain("Consider moving");
    expect(calibration(Array.from({ length: 12 }, () => v("minor", 92))).line).toContain("Consider moving the pass mark up by 7");
    expect(calibration([v("minor", 86)]).line).toContain("in line with editors");
  });
});
