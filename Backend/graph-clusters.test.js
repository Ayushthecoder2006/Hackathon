const test = require("node:test");
const assert = require("node:assert/strict");

process.env.DATASET_WORKBOOK = "t1.xlsx";
const { components, dependencies } = require("./services/loadData");
const simulate = require("./services/riskEngine");

test("10k clusters workbook contains 10,000 services and 50,000 links", () => {
    assert.equal(components.length, 10000);
    assert.equal(dependencies.length, 50000);
});

test("S00001 outage reaches exactly the other 99 services in its cluster", () => {
    const affected = simulate("S00001", "Unavailable");
    const expected = Array.from({ length: 99 }, (_, i) => "S" + String(i + 2).padStart(5, "0"));
    assert.deepEqual(affected.map(row => row.componentId).sort(), expected);
    const neighbor = affected.find(row => row.componentId === "S00002");
    assert.equal(neighbor.riskScore, 3);
    assert.deepEqual(neighbor.path, ["S00001", "S00002"]);
    assert.deepEqual(neighbor.evidence, ["L1"]);
});

test("S00001 auth change has no matching first-hop dependencies", () => {
    assert.deepEqual(simulate("S00001", "Auth incompatible"), []);
});
