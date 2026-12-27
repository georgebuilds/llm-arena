import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPinia, setActivePinia } from "pinia";
import { useLoadout } from "../app/stores/loadout.ts";
import { useSettingsStore } from "../app/stores/settings.ts";

function installMockWindow(opts: {
  sessionStorage?: Partial<Storage>;
  localStorage?: Partial<Storage>;
}) {
  const origWindow = globalThis.window;
  (globalThis as unknown as { window: unknown }).window = {
    sessionStorage: opts.sessionStorage ?? {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    localStorage: opts.localStorage ?? {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
  };
  return () => {
    (globalThis as unknown as { window: unknown }).window = origWindow;
  };
}

function sampleBout(topic: string) {
  return {
    leftModelId: "gpt-4o",
    leftMaskId: "unmasked",
    rightModelId: "claude-sonnet",
    rightMaskId: "scholar",
    mode: "debate",
    topic,
    rounds: 1,
    transcript: [
      { side: "left" as const, text: "Opening statement" },
      { side: "right" as const, text: "Counterpoint" },
    ],
    winner: "left" as const,
    reason: "Clearer argument",
    scores: { clarity: { left: 85, right: 78 } },
    judged: true,
  };
}

describe("stores/loadout", () => {
  it("falls back to valid combatants and masks for out-of-range wheel selections", () => {
    setActivePinia(createPinia());
    const loadout = useLoadout();
    const { leftModel, rightModel, leftMask, rightMask } = loadout;

    loadout.leftModelIdx = -1;
    loadout.rightModelIdx = Number.NaN;
    loadout.leftMaskIdx = 100;
    loadout.rightMaskIdx = 0.5;

    assert.equal(loadout.leftModel, leftModel);
    assert.equal(loadout.rightModel, rightModel);
    assert.equal(loadout.leftMask, leftMask);
    assert.equal(loadout.rightMask, rightMask);
  });

  it("preserves in-memory bout history when sessionStorage is completely blocked", () => {
    const restore = installMockWindow({
      sessionStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
    });
    try {
      setActivePinia(createPinia());
      const loadout = useLoadout();
      loadout.recordBout(sampleBout("First"));
      loadout.recordBout(sampleBout("Second"));
      loadout.recordBout(sampleBout("Third"));

      assert.equal(loadout.bouts.length, 3);
      assert.deepEqual(
        loadout.bouts.map((b) => b.topic),
        ["Third", "Second", "First"],
      );
    } finally {
      restore();
    }
  });

  it("drops malformed bout records from sessionStorage during loadHistory()", () => {
    const valid = { ...sampleBout("Valid"), id: "b1", timestamp: 1700000000000 };
    const corrupted = [
      null,
      { id: "missing-scores", timestamp: 1, leftModelId: "a", rightModelId: "b", winner: "left", transcript: [] },
      { ...valid, id: "bad-winner", winner: "center" },
      { ...valid, id: "bad-transcript", transcript: "not-an-array" },
      { ...valid, id: "null-score", scores: { clarity: null } },
      { ...valid, id: "string-score", scores: { clarity: { left: "85", right: 78 } } },
      { ...valid, id: "missing-score", scores: { clarity: { left: 85 } } },
      valid,
    ];
    const restore = installMockWindow({
      sessionStorage: {
        getItem: () => JSON.stringify(corrupted),
        setItem: () => {},
      },
    });
    try {
      setActivePinia(createPinia());
      const loadout = useLoadout();
      loadout.loadHistory();

      assert.equal(loadout.bouts.length, 1);
      assert.equal(loadout.bouts[0].id, "b1");
    } finally {
      restore();
    }
  });
});

describe("stores/settings", () => {
  it("hydrates a saved OpenRouter key even when Pinia state was pre-populated by SSR", () => {
    const restore = installMockWindow({
      localStorage: {
        getItem: (k: string) =>
          k === "arena:settings" ? JSON.stringify({ apiKey: "sk-or-v1-secret" }) : null,
        setItem: () => {},
      },
    });
    try {
      const pinia = createPinia();
      // Simulate @pinia/nuxt hydrating empty server-rendered state before store init
      pinia.state.value.settings = { apiKey: "" };
      setActivePinia(pinia);

      const settings = useSettingsStore();
      assert.equal(settings.hasApiKey, false);

      settings.hydrateFromStorage();
      assert.equal(settings.apiKey, "sk-or-v1-secret");
      assert.equal(settings.hasApiKey, true);
    } finally {
      restore();
    }
  });

  it("ignores empty or whitespace drafts in saveDraft", () => {
    const writes: string[] = [];
    const restore = installMockWindow({
      localStorage: {
        getItem: (k: string) =>
          k === "arena:settings" ? JSON.stringify({ apiKey: "sk-or-v1-existing" }) : null,
        setItem: (_k: string, v: string) => {
          writes.push(v);
        },
      },
    });
    try {
      setActivePinia(createPinia());
      const settings = useSettingsStore();
      assert.equal(settings.apiKey, "sk-or-v1-existing");

      assert.equal(settings.saveDraft(""), false);
      assert.equal(settings.saveDraft("   \t\n "), false);
      assert.equal(settings.apiKey, "sk-or-v1-existing");
      assert.equal(writes.length, 0);

      assert.equal(settings.saveDraft("  sk-or-v1-updated  "), true);
      assert.equal(settings.apiKey, "sk-or-v1-updated");
      assert.deepEqual(writes, [JSON.stringify({ apiKey: "sk-or-v1-updated" })]);
    } finally {
      restore();
    }
  });
});
