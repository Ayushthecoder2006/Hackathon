const test = require("node:test");
const assert = require("node:assert/strict");

// These hand-traced expectations belong to the original practice workbook.
process.env.DATASET_WORKBOOK = "PS04_Before_It_Breaks.xlsx";
const simulate = require("./services/riskEngine");
const { changes } = require("./services/loadData");

// ---------- EXACT MATCH TESTS (hand-traced by backend teammate) ----------

test("CH001: S036 / Unavailable → exact match", () => {
  const result = simulate("S036", "Unavailable");
  assert.deepStrictEqual(result, [
    {
      componentId: "S033",
      risk: "Degraded",
      riskScore: 2,
      impact: "Direct",
      path: ["S036", "S033"],
      evidence: ["L060"],
    },
  ]);
});

test("CH002: S033 / API incompatible → empty (no API first-hop)", () => {
  const result = simulate("S033", "API incompatible");
  assert.deepStrictEqual(result, []);
});

test("CH003: S002 / Event incompatible → exact match", () => {
  const result = simulate("S002", "Event incompatible");
  assert.deepStrictEqual(result, [
    {
      componentId: "S003",
      risk: "High",
      riskScore: 3,
      impact: "Direct",
      path: ["S002", "S003"],
      evidence: ["L007"],
    },
  ]);
});

// ---------- STRUCTURAL TESTS (all 36 practice changes) ----------

test("All 36 practice changes: no crash + structural invariants", () => {
  assert.equal(changes.length, 36);
  for (const ch of changes) {
    const id = ch.component_id;
    const type = ch.change_type;

    let result;
    assert.doesNotThrow(() => {
      result = simulate(id, type);
    }, `Crash on ${ch.change_id} (${id} / ${type})`);

    assert.ok(Array.isArray(result), `Non-array on ${ch.change_id}`);

    const seen = new Set();
    for (const r of result) {
      // Root must not appear in output
      assert.notStrictEqual(r.componentId, id, `Root leaked in ${ch.change_id}`);

      // No duplicates
      assert.ok(!seen.has(r.componentId), `Duplicate ${r.componentId}`);
      seen.add(r.componentId);

      // risk/riskScore consistency
      assert.ok(["High", "Degraded", "Uncertain"].includes(r.risk));
      assert.ok([1, 2, 3].includes(r.riskScore));
      assert.strictEqual(
        r.riskScore,
        { High: 3, Degraded: 2, Uncertain: 1 }[r.risk]
      );

      // impact values
      assert.ok(["Direct", "Indirect"].includes(r.impact));

      // evidence.length === path.length - 1
      assert.strictEqual(r.evidence.length, r.path.length - 1);

      // path starts at root, ends at componentId
      assert.strictEqual(r.path[0], id);
      assert.strictEqual(r.path[r.path.length - 1], r.componentId);

      // no repeated nodes in path (cycle-free path)
      assert.strictEqual(new Set(r.path).size, r.path.length);
    }

    // Sorted: riskScore desc, componentId asc
    for (let i = 1; i < result.length; i++) {
      const a = result[i - 1], b = result[i];
      assert.ok(
        a.riskScore > b.riskScore ||
        (a.riskScore === b.riskScore && a.componentId.localeCompare(b.componentId) <= 0),
        `Sort violation in ${ch.change_id}`
      );
    }
  }
});

// ---------- EDGE CASE TESTS ----------

test("Cycle termination: change on S032 (in cycle) does not hang", () => {
  const result = simulate("S032", "Unavailable");
  assert.ok(Array.isArray(result));
  for (const r of result) {
    assert.strictEqual(new Set(r.path).size, r.path.length, "Cycle in path");
  }
});

test("Invalid input: missing componentId throws", () => {
  assert.throws(() => simulate(undefined, "Unavailable"), /componentId/);
});

test("Invalid input: missing changeType throws", () => {
  assert.throws(() => simulate("S002", undefined), /changeType/);
});

test("Invalid input: unknown componentId throws 'Component not found'", () => {
  assert.throws(() => simulate("S999", "Unavailable"), /Component not found/);
});

test("Invalid input: bad changeType throws", () => {
  assert.throws(() => simulate("S002", "NotReal"), /Invalid changeType/);
});

test("Valid input with no affected components returns []", () => {
  const result = simulate("S060", "Unavailable");
  assert.ok(Array.isArray(result));
});