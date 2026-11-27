// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  activeAlarms,
  alarmCauses,
  GAP_MS,
  idleScheduler,
  interrupted,
  nextSound,
  queueChat,
  REPEAT_MS,
  waitingSummary,
  type AlarmKind,
  type Scheduler,
  type SoundKind,
} from "./alarms";
import type { CounterOrder } from "./counter/types";

const MIN = 60_000;
const T0 = Date.parse("2026-11-27T19:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const DURATION: Record<SoundKind, number> = { new: 900, late: 800, service: 1000, chat: 300 };

type O = Pick<CounterOrder, "id" | "status" | "ready_at">;
const pending = (id: string): O => ({ id, status: "pending", ready_at: null });
const cooking = (id: string, readyInMin: number): O => ({ id, status: "accepted", ready_at: iso(T0 + readyInMin * MIN) });

describe("which alarms ring (they follow the state)", () => {
  test("nothing waiting: silence", () => {
    const causes = alarmCauses({ orders: [cooking("a", 5)], requests: [] }, T0);
    assert.deepEqual(causes, { new: [], late: [], service: [] });
    assert.equal(activeAlarms(causes).size, 0);
  });

  test("new rings while any order is pending; late while any accepted order is past ready_at; service while a request is open", () => {
    const causes = alarmCauses(
      { orders: [pending("p1"), pending("p2"), cooking("ok", 3), cooking("late", -1)], requests: [{ id: "r1" }] },
      T0,
    );
    assert.deepEqual(causes, { new: ["p1", "p2"], late: ["late"], service: ["r1"] });
    assert.deepEqual([...activeAlarms(causes)], ["new", "late", "service"]);
  });

  test("late starts the moment ready_at passes, not before", () => {
    const orders = [cooking("a", 2)];
    assert.deepEqual(alarmCauses({ orders, requests: [] }, T0 + 2 * MIN).late, []);
    assert.deepEqual(alarmCauses({ orders, requests: [] }, T0 + 2 * MIN + 1).late, ["a"]);
  });

  test("served, rejected and cancelled orders never ring (resolved elsewhere stops the alarm)", () => {
    const orders: O[] = [
      { id: "s", status: "served", ready_at: iso(T0 - 30 * MIN) },
      { id: "r", status: "rejected", ready_at: null },
      { id: "c", status: "cancelled", ready_at: iso(T0 - 30 * MIN) },
    ];
    assert.equal(activeAlarms(alarmCauses({ orders, requests: [] }, T0)).size, 0);
  });

  test("added time stops the late alarm", () => {
    const before = alarmCauses({ orders: [cooking("a", -3)], requests: [] }, T0);
    const after = alarmCauses({ orders: [cooking("a", 2)], requests: [] }, T0);
    assert.deepEqual([before.late, after.late], [["a"], []]);
  });

  test("a tapped button stops its alarm at once; a failed action brings it back", () => {
    const state = { orders: [pending("p1"), cooking("l1", -2)], requests: [{ id: "r1" }] };
    const tapped = alarmCauses(state, T0, new Set(["p1", "l1", "r1"]));
    assert.equal(activeAlarms(tapped).size, 0);
    const failed = alarmCauses(state, T0, new Set());
    assert.deepEqual([...activeAlarms(failed)], ["new", "late", "service"]);
  });

  test("only the tapped item is excluded; others keep the alarm going", () => {
    const causes = alarmCauses({ orders: [pending("p1"), pending("p2")], requests: [] }, T0, new Set(["p1"]));
    assert.deepEqual(causes.new, ["p2"]);
  });

  test("summary in plain words", () => {
    assert.equal(
      waitingSummary({ new: ["a", "b", "c"], late: ["d"], service: ["e", "f"] }),
      "3 new orders, 1 late order, 2 waiter or bill requests",
    );
    assert.equal(waitingSummary({ new: [], late: [], service: [] }), "");
  });
});

// Runs the scheduler like the dashboard does (a tick every 250 ms) and
// records every sound that starts.
function simulate(
  activeAt: (t: number) => AlarmKind[],
  untilMs: number,
  options: { chatAt?: number[]; start?: Scheduler } = {},
): { at: number; sound: SoundKind }[] {
  let state = options.start ?? idleScheduler();
  const played: { at: number; sound: SoundKind }[] = [];
  const chats = [...(options.chatAt ?? [])];
  for (let t = 0; t <= untilMs; t += 250) {
    while (chats.length && chats[0] <= t) {
      chats.shift();
      state = queueChat(state);
    }
    const result = nextSound(state, new Set(activeAt(t)), t, DURATION);
    state = result.state;
    if (result.sound) played.push({ at: t, sound: result.sound });
  }
  return played;
}

function assertNoOverlap(played: { at: number; sound: SoundKind }[]) {
  for (let i = 1; i < played.length; i++) {
    const previous = played[i - 1];
    assert.ok(
      played[i].at >= previous.at + DURATION[previous.sound] + GAP_MS,
      `${played[i].sound} at ${played[i].at} overlaps ${previous.sound} at ${previous.at}`,
    );
  }
}

describe("when sounds play", () => {
  test("one alarm: heard straight away, then repeats every REPEAT_MS, not sooner", () => {
    const played = simulate(() => ["new"], 12_999);
    assert.deepEqual(played.map((p) => p.at), [0, REPEAT_MS, 2 * REPEAT_MS, 3 * REPEAT_MS]);
    assert.ok(played.every((p) => p.sound === "new"));
  });

  test("it stops as soon as the state is resolved", () => {
    const played = simulate((t) => (t < 5_000 ? ["late"] : []), 20_000);
    assert.deepEqual(played.map((p) => p.at), [0, REPEAT_MS]);
  });

  test("two active alarms take turns and never overlap", () => {
    const played = simulate(() => ["new", "service"], 30_000);
    assertNoOverlap(played);
    const sounds = played.map((p) => p.sound);
    assert.deepEqual(sounds.slice(0, 6), ["new", "service", "new", "service", "new", "service"]);
    const count = (kind: SoundKind) => sounds.filter((s) => s === kind).length;
    assert.ok(Math.abs(count("new") - count("service")) <= 1);
  });

  test("three active alarms: each is heard in every round, no overlap", () => {
    const played = simulate(() => ["new", "late", "service"], 40_000);
    assertNoOverlap(played);
    for (let i = 0; i + 3 <= played.length; i += 3) {
      assert.deepEqual(new Set(played.slice(i, i + 3).map((p) => p.sound)), new Set(["new", "late", "service"]));
    }
  });

  test("a newly active alarm is heard right after the current sound, before any repeat", () => {
    // "new" rings from 0; a request arrives at 2 s; at 4 s "new" would be due again.
    const played = simulate((t) => (t < 2_000 ? ["new"] : ["new", "service"]), 5_999);
    assert.deepEqual(
      played.map((p) => [p.at, p.sound]),
      [
        [0, "new"],
        [2_000, "service"],
        [4_000, "new"],
      ],
    );
  });

  test("an arrival while another sound plays waits only for that sound to end", () => {
    const played = simulate((t) => (t < 250 ? ["new"] : ["new", "late"]), 3_000);
    assert.deepEqual(played[1], { at: Math.ceil((DURATION.new + GAP_MS) / 250) * 250, sound: "late" });
  });

  test("an alarm that stopped and came back counts as new and rings at once", () => {
    const played = simulate((t) => (t < 1_000 || t >= 2_000 ? ["service"] : []), 3_000);
    assert.deepEqual(played.map((p) => p.at), [0, 2_000]);
  });

  test("chat: one sound per message batch, never repeated, never over an alarm", () => {
    const quiet = simulate(() => [], 20_000, { chatAt: [1_000] });
    assert.deepEqual(quiet, [{ at: 1_000, sound: "chat" }]);

    const busy = simulate(() => ["new"], 10_000, { chatAt: [250] });
    assertNoOverlap(busy);
    assert.equal(busy.filter((p) => p.sound === "chat").length, 1);
    assert.equal(busy[0].sound, "new");
  });

  test("cutting a sound short frees the next slot quickly", () => {
    const state: Scheduler = { busyUntil: 5_000, lastPlayed: { new: 0 }, chatWaiting: false };
    const freed = interrupted(state, 1_000);
    assert.equal(freed.busyUntil, 1_150);
    assert.equal(nextSound(freed, new Set(["late"]), 1_150, DURATION).sound, "late");
  });

  test("unmute (a fresh scheduler) rings everything waiting, one after another", () => {
    const played = simulate(() => ["service", "new"], 4_000);
    assert.deepEqual(played.slice(0, 2).map((p) => p.sound), ["new", "service"]);
  });
});
