import assert from "node:assert/strict";
import { it } from "node:test";
import { boutText } from "../app/utils/boutResult.ts";

it("copies the exact prompt, participants, omissions and provenance with the transcript", () => {
  const text = boutText({
    id: "test", timestamp: 0, mode: "interview", rounds: 1,
    leftModelId: "a", rightModelId: "b", leftMaskId: "scholar", rightMaskId: "skeptic",
    topic: "A question\nwith two lines?", openingPrompt: "Interview topic: A question\nwith two lines?",
    leftProviderId: "lab/model-a", rightProviderId: "lab/model-b", judgeProviderId: "lab/judge",
    transcriptSource: "live", judged: true, winner: "right", reason: "Specific answer",
    transcript: [{ side: "left", text: "Which one?" }, { side: "right", text: "B." }],
    scores: { clarity: { left: 0, right: 80 } }, unscoredCriteria: ["rigor"],
  });
  for (const expected of [
    "Live replies · AI verdict", "Format: interview · 1 round",
    "Left: lab/model-a (scholar)", "Right: lab/model-b (skeptic)", "Configured judge: lab/judge",
    "Opening prompt: Interview topic: A question\nwith two lines?", "one exchange",
    "clarity: 0 / 80", "rigor: Unscored", "[left]\nWhich one?", "[right]\nB.",
  ]) assert.ok(text.includes(expected), expected);
});
