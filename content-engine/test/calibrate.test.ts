import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MIN_VERDICTS, blindSpots, collectPoints, recordVerdict, suggest, type Point } from "../scripts/calibrate";

const pt = (score: number, accepted: boolean, voice = 7): Point => ({ run: `r${score}`, format: "blog:seo", score, accepted, criteria: { accuracy: accepted ? 9 : 6, voice } });

describe("calibration", () => {
  test("waits for enough verdicts", () => {
    const s = suggest([pt(90, true), pt(70, false)], 82);
    expect(s.suggested).toBeNull();
    expect(s.reason).toContain(`of ${MIN_VERDICTS}`);
  });

  test("suggests a higher threshold when editors reject pieces the rubric passes", () => {
    const pts = [...[91, 92, 93, 94, 95, 96].map((s) => pt(s, true)), ...[83, 84, 85, 86, 70, 72].map((s) => pt(s, false))];
    const s = suggest(pts, 82);
    expect(s.suggested).toBeGreaterThan(86);
    expect(s.suggested).toBeLessThanOrEqual(91);
  });

  test("keeps the current threshold when it already separates verdicts", () => {
    const pts = [...[85, 88, 90, 92, 94, 96].map((s) => pt(s, true)), ...[60, 65, 70, 75, 78, 80].map((s) => pt(s, false))];
    expect(suggest(pts, 82).suggested).toBe(82);
  });

  test("flags criteria that do not separate accepted from rejected", () => {
    const spots = blindSpots([pt(90, true, 6), pt(85, false, 8)]);
    expect(spots.map((s) => s.id)).toEqual(["voice"]);
  });

  test("reads verdicts from run folders", () => {
    const runs = mkdtempSync(join(tmpdir(), "cal-"));
    const dir = join(runs, "2026-12-10-x");
    mkdirSync(dir);
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ format: "blog:seo", passes: [{ n: 1 }, { n: 2 }] }));
    writeFileSync(join(dir, "07-decision-p2.json"), JSON.stringify({ total: 88, per_criterion: [{ id: "accuracy", raw: 9 }] }));
    recordVerdict(dir, { accepted: false, date: "2026-12-10" });
    expect(collectPoints(runs)).toEqual([{ run: "2026-12-10-x", format: "blog:seo", score: 88, accepted: false, criteria: { accuracy: 9 } }]);
  });
});
