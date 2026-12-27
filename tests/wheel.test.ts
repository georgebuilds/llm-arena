import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextTick, ref } from "vue";
import { useArenaWheel } from "../app/composables/useArenaWheel.ts";

function installFakeRaf() {
  let now = 0;
  let nextId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();

  const origNow = performance.now.bind(performance);
  const origRaf = globalThis.requestAnimationFrame;
  const origCancel = globalThis.cancelAnimationFrame;

  performance.now = () => now;
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
    const id = nextId++;
    callbacks.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id: number) => {
    callbacks.delete(id);
  };

  async function advance(ms: number) {
    now += ms;
    const pending = [...callbacks.entries()];
    callbacks.clear();
    for (const [, cb] of pending) {
      cb(now);
    }
    await nextTick();
  }

  function restore() {
    performance.now = origNow;
    globalThis.requestAnimationFrame = origRaf;
    globalThis.cancelAnimationFrame = origCancel;
  }

  return { advance, restore, pendingCount: () => callbacks.size };
}

describe("useArenaWheel", () => {
  it("fires onSnap after step() completes even though watch(rotation) updates selectedIdx mid-animation", async () => {
    const raf = installFakeRaf();
    try {
      const snapped: number[] = [];
      const wheel = useArenaWheel({
        itemCount: ref(14),
        selectionAxis: 0,
        spinDirection: 1,
        initialIdx: 0,
        onSnap: (i) => snapped.push(i),
      });

      wheel.step(1);
      // Advance in normal 16ms frames across the 320ms snap duration
      for (let i = 0; i < 25; i++) {
        await raf.advance(16);
      }

      assert.equal(wheel.selectedIdx.value, 1);
      assert.deepEqual(snapped, [1]);
    } finally {
      raf.restore();
    }
  });

  it("fires onSnap after a drag crosses into a new slot", async () => {
    const raf = installFakeRaf();
    try {
      const snapped: number[] = [];
      const wheel = useArenaWheel({
        itemCount: ref(8),
        selectionAxis: 0,
        spinDirection: 1,
        initialIdx: 0,
        onSnap: (i) => snapped.push(i),
      });

      // Center at (0, 0), start at angle 0 (x=100, y=0)
      wheel.startDrag(100, 0, 0, 0);
      await raf.advance(16);
      // Rotate by -pi/4 (one slot on an 8-item wheel -> idx 1)
      wheel.moveDrag(Math.cos(-Math.PI / 4) * 100, Math.sin(-Math.PI / 4) * 100);
      await raf.advance(16);
      // Stop movement before release so inertia is minimal
      wheel.moveDrag(Math.cos(-Math.PI / 4) * 100, Math.sin(-Math.PI / 4) * 100);
      await raf.advance(16);
      wheel.endDrag();

      for (let i = 0; i < 60; i++) {
        await raf.advance(16);
      }

      assert.equal(wheel.selectedIdx.value, 1);
      assert.deepEqual(snapped, [1]);
    } finally {
      raf.restore();
    }
  });

  it("accumulates rapid chevron clicks mid-animation instead of dropping them", async () => {
    const raf = installFakeRaf();
    try {
      const snapped: number[] = [];
      const wheel = useArenaWheel({
        itemCount: ref(14),
        selectionAxis: 0,
        spinDirection: 1,
        initialIdx: 0,
        onSnap: (i) => snapped.push(i),
      });

      wheel.step(1);
      await raf.advance(32); // only ~10% of 320ms elapsed (< 0.5 slot)
      wheel.step(1);
      await raf.advance(32);
      wheel.step(1);

      for (let i = 0; i < 30; i++) {
        await raf.advance(16);
      }

      assert.equal(wheel.selectedIdx.value, 3);
      assert.deepEqual(snapped, [3]);
    } finally {
      raf.restore();
    }
  });

  it("clamps large inertia dt spikes (e.g. backgrounded tab resume)", async () => {
    const raf = installFakeRaf();
    try {
      const wheel = useArenaWheel({
        itemCount: ref(14),
        selectionAxis: 0,
        spinDirection: 1,
        initialIdx: 0,
      });

      wheel.startDrag(100, 0, 0, 0);
      await raf.advance(16);
      wheel.moveDrag(Math.cos(-0.2) * 100, Math.sin(-0.2) * 100);
      wheel.endDrag();

      const rotBefore = wheel.rotation.value;
      // Simulate a 10-second background tab pause
      await raf.advance(10_000);
      const delta = Math.abs(wheel.rotation.value - rotBefore);
      // With dt clamped to 0.05s, velocity (~12.5 rad/s) can move at most ~0.65 rad,
      // not 125 rad.
      assert.ok(delta < 2, `expected clamped rotation delta < 2 rad, got ${delta}`);
    } finally {
      raf.restore();
    }
  });

  it("syncToIdx silently moves along the shortest angular path without firing onCross or onSnap", async () => {
    const raf = installFakeRaf();
    try {
      let crosses = 0;
      const snapped: number[] = [];
      const wheel = useArenaWheel({
        itemCount: ref(14),
        selectionAxis: 0,
        spinDirection: 1,
        initialIdx: 0,
        onCross: () => { crosses++; },
        onSnap: (i) => snapped.push(i),
      });

      wheel.syncToIdx(12); // shortest path from 0 on 14-item wheel is -2 slots, not +12
      for (let i = 0; i < 30; i++) {
        await raf.advance(16);
      }

      assert.equal(wheel.selectedIdx.value, 12);
      assert.equal(crosses, 0);
      assert.deepEqual(snapped, []);
      // Rotation should be +2 * spacing (2 slots backward), not -12 * spacing
      assert.ok(Math.abs(wheel.rotation.value - 2 * wheel.spacing.value) < 1e-6);
    } finally {
      raf.restore();
    }
  });
});
