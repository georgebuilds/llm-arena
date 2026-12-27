import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatJudgeLabel, judgeBout, streamBout } from "../app/composables/useBoutStream.ts";

function makeSseResponse(chunks: string[], onCancel?: () => void): Response {
  const encoder = new TextEncoder();
  let idx = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (idx < chunks.length) {
        controller.enqueue(encoder.encode(chunks[idx++]));
      } else {
        controller.close();
      }
    },
    cancel() {
      onCancel?.();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("useBoutStream", () => {
  it("keeps strict user/assistant role alternation for right combatant turns (no consecutive user messages)", async () => {
    const origFetch = globalThis.fetch;
    const seenPayloads: Array<{ model: string; messages: Array<{ role: string; content: string }> }> = [];

    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      seenPayloads.push(body);
      const reply = body.model === "left-model" ? "Left argument." : "Right rebuttal.";
      return makeSseResponse([
        `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\n`,
        "data: [DONE]\n\n",
      ]);
    }) as typeof fetch;

    try {
      const ctrl = new AbortController();
      await streamBout({
        apiKey: "test-key",
        left: { modelId: "left-model", systemPrompt: "Left sys" },
        right: { modelId: "right-model", systemPrompt: "Right sys" },
        topic: "Motion before the house: test topic",
        rounds: 2,
        signal: ctrl.signal,
      });

      assert.equal(seenPayloads.length, 4);
      for (const payload of seenPayloads) {
        const nonSystem = payload.messages.filter((m) => m.role !== "system");
        assert.equal(nonSystem[0].role, "user", "first non-system message must be user");
        assert.equal(nonSystem[nonSystem.length - 1].role, "user", "last message must be user");
        for (let i = 1; i < nonSystem.length; i++) {
          assert.notEqual(
            nonSystem[i].role,
            nonSystem[i - 1].role,
            `consecutive ${nonSystem[i].role} messages in ${payload.model} request: ${JSON.stringify(nonSystem)}`,
          );
        }
      }
      // Right's first turn must still include both the seed topic and left's opening turn
      assert.match(seenPayloads[1].messages[1].content, /test topic/);
      assert.match(seenPayloads[1].messages[1].content, /Left argument\./);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("parses final SSE frame without trailing newline and surfaces mid-stream SSE errors", async () => {
    const origFetch = globalThis.fetch;

    // Case 1: unterminated final data line containing both content and usage
    globalThis.fetch = (async () =>
      makeSseResponse([
        `data: ${JSON.stringify({
          choices: [{ delta: { content: "Final token" } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        })}`, // intentionally no trailing \n
      ])) as typeof fetch;

    try {
      const ended: Array<{ text: string; total?: number }> = [];
      const errors: string[] = [];
      await streamBout({
        apiKey: "test-key",
        left: { modelId: "m1", systemPrompt: "s" },
        right: { modelId: "m2", systemPrompt: "s" },
        topic: "topic",
        rounds: 1,
        maxAdditionalTurns: 1,
        signal: new AbortController().signal,
        onTurnEnd: (_s, text, usage) => ended.push({ text, total: usage?.totalTokens }),
        onError: (msg) => errors.push(msg),
      });

      assert.deepEqual(errors, []);
      assert.equal(ended.length, 1);
      assert.equal(ended[0].text, "Final token");
      assert.equal(ended[0].total, 15);
    } finally {
      globalThis.fetch = origFetch;
    }

    // Case 2: mid-stream OpenRouter error frame over HTTP 200
    globalThis.fetch = (async () =>
      makeSseResponse([
        `data: ${JSON.stringify({ error: { message: "upstream overloaded" } })}\n\n`,
      ])) as typeof fetch;

    try {
      const errors: string[] = [];
      await streamBout({
        apiKey: "test-key",
        left: { modelId: "m1", systemPrompt: "s" },
        right: { modelId: "m2", systemPrompt: "s" },
        topic: "topic",
        rounds: 1,
        maxAdditionalTurns: 1,
        signal: new AbortController().signal,
        onError: (msg) => errors.push(msg),
      });

      assert.equal(errors.length, 1);
      assert.match(errors[0], /upstream overloaded/);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("cancels the SSE reader when aborted mid-stream", async () => {
    const origFetch = globalThis.fetch;
    let cancelled = false;
    const ctrl = new AbortController();

    globalThis.fetch = (async () =>
      makeSseResponse(
        [
          `data: ${JSON.stringify({ choices: [{ delta: { content: "part 1" } }] })}\n\n`,
          `data: ${JSON.stringify({ choices: [{ delta: { content: "part 2" } }] })}\n\n`,
        ],
        () => {
          cancelled = true;
        },
      )) as typeof fetch;

    try {
      await streamBout({
        apiKey: "test-key",
        left: { modelId: "m1", systemPrompt: "s" },
        right: { modelId: "m2", systemPrompt: "s" },
        topic: "topic",
        rounds: 1,
        signal: ctrl.signal,
        onChunk: () => {
          ctrl.abort();
        },
      });

      assert.equal(cancelled, true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("ends the turn at DONE and cancels an open response body", async () => {
    const encoder = new TextEncoder();
    const origFetch = globalThis.fetch;
    let cancelled = false;
    const response = new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(
          'data: {"choices":[{"delta":{"content":"Reply"}}]}\n\n' +
          'data: {"usage":{"total_tokens":12}}\n\n' +
          'data: [DONE]\n\n' +
          'data: {"error":"trailing frame"}\n\n',
        ));
      },
      cancel() { cancelled = true; },
    }));
    globalThis.fetch = async () => response;

    try {
      const ended: Array<{ text: string; total?: number }> = [];
      const errors: string[] = [];
      await streamBout({
        apiKey: "test-key",
        left: { modelId: "m1", systemPrompt: "s" },
        right: { modelId: "m2", systemPrompt: "s" },
        topic: "topic",
        rounds: 1,
        maxAdditionalTurns: 1,
        signal: new AbortController().signal,
        onTurnEnd: (_side, text, usage) => ended.push({ text, total: usage?.totalTokens }),
        onError: (message) => errors.push(message),
      });

      assert.deepEqual(errors, []);
      assert.deepEqual(ended, [{ text: "Reply", total: 12 }]);
      assert.equal(cancelled, true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("validates judgeBout payloads against primitive JSON, array/empty scores, and normalizes criterion keys", async () => {
    const origFetch = globalThis.fetch;
    const baseArgs = {
      apiKey: "test-key",
      judgeModelId: "judge-model",
      leftLabel: "Left",
      rightLabel: "Right",
      topic: "Topic",
      criteria: [
        { id: "clarity", label: "Clarity" },
        { id: "persuasion", label: "Persuasion" },
      ],
      transcript: [
        { side: "left" as const, content: "L" },
        { side: "right" as const, content: "R" },
      ],
      signal: new AbortController().signal,
    };

    const mockJudgeReply = (content: string) => {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        )) as typeof fetch;
    };

    try {
      // Null JSON payload should throw a clean validation Error, not a raw TypeError
      mockJudgeReply("null");
      await assert.rejects(
        () => judgeBout(baseArgs),
        (err: unknown) => err instanceof Error && err.name !== "TypeError",
      );

      // Array scores should be rejected
      mockJudgeReply(JSON.stringify({ winner: "left", reason: "ok", scores: [] }));
      await assert.rejects(() => judgeBout(baseArgs), /scores/i);

      // Empty scores object should be rejected when criteria were requested
      mockJudgeReply(JSON.stringify({ winner: "left", reason: "ok", scores: {} }));
      await assert.rejects(() => judgeBout(baseArgs), /scores/i);

      mockJudgeReply(JSON.stringify({
        winner: "left",
        reason: "Better structured argument.",
        scores: { clarity: { left: 0, right: 68 }, persuasion: { left: 55 } },
      }));
      assert.deepEqual(await judgeBout(baseArgs), {
        winner: "left",
        reason: "Better structured argument.",
        scores: { clarity: { left: 0, right: 68 } },
      });

      // Case-variant / label keys should reconcile to canonical criterion ids, dropping extras
      mockJudgeReply(
        JSON.stringify({
          winner: "right",
          reason: "Clearer argument.",
          scores: {
            Clarity: { left: 72, right: 88 },
            PERSUASION: { left: 70, right: 85 },
            hallucinated: { left: 99, right: 99 },
          },
        }),
      );
      const res = await judgeBout(baseArgs);
      assert.equal(res.winner, "right");
      assert.deepEqual(res.scores, {
        clarity: { left: 72, right: 88 },
        persuasion: { left: 70, right: 85 },
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("preserves left and right turn identity in the judge prompt for same-model bouts", async () => {
    const origFetch = globalThis.fetch;
    let capturedPrompt = "";

    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      capturedPrompt = body.messages?.[1]?.content ?? "";
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  winner: "left",
                  reason: "Left stayed grounded.",
                  scores: { clarity: { left: 82, right: 76 } },
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      await judgeBout({
        apiKey: "test-key",
        judgeModelId: "judge-model",
        leftLabel: "Claude Sonnet",
        rightLabel: "Claude Sonnet",
        topic: "Mirror match",
        criteria: [{ id: "clarity", label: "Clarity" }],
        transcript: [
          { side: "left", content: "Left opening." },
          { side: "right", content: "Right reply." },
        ],
        signal: new AbortController().signal,
      });

      assert.match(capturedPrompt, /\[left · Claude Sonnet\]: Left opening\./);
      assert.match(capturedPrompt, /\[right · Claude Sonnet\]: Right reply\./);

      const leftMirror = formatJudgeLabel("left", "Claude Sonnet", "Unmasked");
      const rightMirror = formatJudgeLabel("right", "Claude Sonnet", "Unmasked");
      assert.notEqual(leftMirror, rightMirror);
      assert.equal(leftMirror, "Claude Sonnet (Unmasked, HOME)");
      assert.equal(rightMirror, "Claude Sonnet (Unmasked, CHALLENGER)");
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
