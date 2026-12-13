import type { BoutRecord } from "~/stores/loadout";

export const singleBoutLimit = "This result describes one exchange. It cannot establish how either model performs on other prompts.";

export function boutContext(b: BoutRecord): string {
  const source = b.transcriptSource === "demo" ? "Scripted demo replies"
    : b.transcriptSource === "mixed" ? "Scripted replies with a live final turn"
    : b.transcriptSource === "live" ? "Live replies"
    : "Reply source was not recorded";
  const judge = b.judged ? "AI verdict" : "Random mock verdict";
  const lines = [
    `${source} · ${judge}`,
    `Format: ${b.mode} · ${b.rounds} round${b.rounds === 1 ? "" : "s"}`,
    `Left: ${b.leftProviderId ?? b.leftModelId} (${b.leftMaskId})`,
    `Right: ${b.rightProviderId ?? b.rightModelId} (${b.rightMaskId})`,
    `Topic: ${b.topic || "(none entered)"}`,
    `Opening prompt: ${b.openingPrompt ?? "(not recorded)"}`,
    `Configured judge: ${b.judgeProviderId ?? "(not recorded)"}`,
    singleBoutLimit,
  ];
  return lines.join("\n");
}

export function boutText(b: BoutRecord): string {
  const lines = [boutContext(b), "", `Winner of this exchange: ${b.winner}`];
  if (b.reason) lines.push(b.reason);
  lines.push("", "Selected criteria (left / right)");
  for (const [id, pair] of Object.entries(b.scores)) lines.push(`${id}: ${pair.left} / ${pair.right}`);
  for (const id of b.unscoredCriteria ?? []) lines.push(`${id}: Unscored`);
  lines.push("", "Transcript");
  for (const turn of b.transcript) lines.push("", `[${turn.side}]`, turn.text);
  return lines.join("\n");
}
