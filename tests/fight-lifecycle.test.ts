import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createFightLifecycle, type TimerDriver } from "../app/utils/fightLifecycle.ts";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function createFakeTimers() {
  let now = 0;
  let nextId = 1;
  const scheduled = new Map<number, { due: number; fn: () => void }>();

  const driver: TimerDriver = {
    setTimeout(fn, ms) {
      const id = nextId++;
      scheduled.set(id, { due: now + ms, fn });
      return id;
    },
    clearTimeout(id) {
      scheduled.delete(id);
    },
  };

  function advance(ms: number) {
    now += ms;
    for (const [id, entry] of [...scheduled.entries()]) {
      if (entry.due <= now && scheduled.has(id)) {
        scheduled.delete(id);
        entry.fn();
      }
    }
  }

  return { driver, advance, pendingCount: () => scheduled.size };
}

describe("FightStage abort lifecycle", () => {
  it("routes every abort trigger in FightStage.vue through abortFight() instead of raw emit('abort')", () => {
    const source = readFileSync(resolve(rootDir, "app/components/arena/FightStage.vue"), "utf8");
    const rawEmitMatches = [...source.matchAll(/emit\((['"])abort\1\)/g)];
    assert.equal(
      rawEmitMatches.length,
      1,
      `expected emit('abort') only inside abortFight(), found ${rawEmitMatches.length} call sites`,
    );
    assert.match(source, /function abortFight\s*\(/);
    assert.match(source, /if \(e\.key === "Escape"\)\s*abortFight\(\)/);
    assert.match(source, /@click="abortFight"[^>]*>← New loadout</);
    assert.match(source, /@click="abortFight"[^>]*>esc</);
  });

  it("cancels scheduled timers, aborts in-flight requests, and cleans up immediately on abort before unmount", () => {
    const fakeTimers = createFakeTimers();
    const events: string[] = [];
    let cancelCalls = 0;
    let cleanupCalls = 0;
    let emitCalls = 0;

    const lifecycle = createFightLifecycle({
      timers: fakeTimers.driver,
      onCancel: () => { cancelCalls++; },
      onCleanup: () => { cleanupCalls++; },
    });

    const myRun = lifecycle.cancelActiveRun();
    const ctrl = lifecycle.beginAbortable();
    assert.ok(ctrl);

    lifecycle.schedule(100, () => events.push("countdown"));
    lifecycle.schedule(250, () => events.push("startBout"));
    assert.equal(fakeTimers.pendingCount(), 2);
    assert.equal(lifecycle.isActive(myRun, ctrl.signal), true);

    // Abort starts the 320ms leave transition; unmount has not fired yet.
    const emitted = lifecycle.abort(() => { emitCalls++; });
    assert.equal(emitted, true);
    assert.equal(emitCalls, 1);
    assert.equal(ctrl.signal.aborted, true);
    assert.equal(lifecycle.closed, true);
    assert.equal(lifecycle.isActive(myRun, ctrl.signal), false);
    assert.equal(fakeTimers.pendingCount(), 0);
    assert.equal(cleanupCalls, 1);
    assert.equal(cancelCalls, 2);

    // Advancing across the 320ms leave transition fires none of the cancelled timers.
    fakeTimers.advance(500);
    assert.equal(events.length, 0);

    // Further actions during the leave transition are blocked and abort is idempotent.
    assert.equal(lifecycle.schedule(50, () => events.push("late")), null);
    assert.equal(lifecycle.beginAbortable(), null);
    assert.equal(lifecycle.abort(() => { emitCalls++; }), false);
    assert.equal(emitCalls, 1);

    // Subsequent unmount (dispose) after the leave transition does not re-emit abort.
    lifecycle.dispose();
    assert.equal(emitCalls, 1);
  });

  it("wraps verdict action buttons cleanly instead of crushing or overflowing the card", () => {
    const source = readFileSync(resolve(rootDir, "app/components/arena/FightStage.vue"), "utf8");
    const actionsRule = source.match(/\.verdict-actions\s*\{([^}]*)\}/);
    assert.ok(actionsRule, "expected .verdict-actions CSS rule");
    assert.match(actionsRule[1], /flex-wrap\s*:\s*wrap/);

    const btnRule = source.match(/\.action-btn\s*\{([^}]*)\}/);
    assert.ok(btnRule, "expected .action-btn CSS rule");
    assert.match(btnRule[1], /white-space\s*:\s*nowrap/);
  });
});
