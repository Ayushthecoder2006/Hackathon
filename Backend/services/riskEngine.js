// services/riskEngine.js — R1–R5 blast radius
// Modified BFS + risk relaxation. Exports simulate(componentId, changeType).

const adj = require("./graph");
const { telemetry } = require("./loadData");

// Telemetry enrichment: a (provider, consumer) pair is "observed" if we've seen
// at least one successful call (OK or Retry). Timeout = not confirmed.
const telemetryConfirmed = new Set();
for (const t of telemetry) {
  if (t.status === "OK" || t.status === "Retry") {
    telemetryConfirmed.add(`${t.provider_id}->${t.consumer_id}`);
  }
}

const RISK = { HIGH: "High", DEGRADED: "Degraded", UNCERTAIN: "Uncertain" };
const RISK_SCORE = { High: 3, Degraded: 2, Uncertain: 1 };

const CONTRACT_MAP = {
  "API incompatible":    "API",
  "Schema incompatible": "Data",
  "Event incompatible":  "Event",
  "Auth incompatible":   "Auth",
  // "Unavailable": undefined → all contracts eligible
};

const VALID_CHANGE_TYPES = new Set([
  "Unavailable",
  "API incompatible",
  "Schema incompatible",
  "Event incompatible",
  "Auth incompatible",
]);

const VALID_STRENGTHS = new Set(["Hard", "Soft", "Unknown"]);
const VALID_EVIDENCE = new Set(["Confirmed", "Observed", "Inferred"]);

// R4: edge → risk name. Check Uncertain conditions first.
function edgeRisk(edge) {
  // Telemetry enrichment: upgrade Inferred → Observed if we've seen real calls
  let evidence = edge.evidence;
  if (evidence === "Inferred" &&
      telemetryConfirmed.has(`${edge.from}->${edge.to}`)) {
    evidence = "Observed";
  }

  const hasStrongEvidence =
    evidence === "Confirmed" || evidence === "Observed";

  if (!VALID_STRENGTHS.has(edge.strength)) return RISK.UNCERTAIN;
  if (!VALID_EVIDENCE.has(evidence)) return RISK.UNCERTAIN;
  if (edge.strength === "Unknown") return RISK.UNCERTAIN;
  if (!hasStrongEvidence) return RISK.UNCERTAIN; // Inferred (or still Inferred after telemetry)

  if (edge.strength === "Hard") return RISK.HIGH;
  if (edge.strength === "Soft") return RISK.DEGRADED;

  return RISK.UNCERTAIN;
}

// R2: first-hop eligibility by change type
function eligibleFirstHop(changeType, edgeContract) {
  if (changeType === "Unavailable") return true;
  return edgeContract === CONTRACT_MAP[changeType];
}

function scoreToRiskName(score) {
  if (score === 3) return RISK.HIGH;
  if (score === 2) return RISK.DEGRADED;
  return RISK.UNCERTAIN;
}

function simulate(componentId, changeType) {
  // ---- Validation ----
  if (!componentId) throw new Error("Missing componentId");
  if (!changeType) throw new Error("Missing changeType");
  if (!VALID_CHANGE_TYPES.has(changeType)) {
    throw new Error(`Invalid changeType: ${changeType}`);
  }
  if (!adj.has(componentId)) {
    throw new Error("Component not found");
  }

  // ---- State ----
  const bestRisk     = new Map();
  const bestPath     = new Map();
  const bestEvidence = new Map();
  const isDirect     = new Set();

  bestRisk.set(componentId, 3);
  bestPath.set(componentId, [componentId]);
  bestEvidence.set(componentId, []);

  const queue = [componentId];
  let head = 0;

  // ---- BFS with risk relaxation ----
  while (head < queue.length) {
    const current = queue[head++];
    const currentRisk = bestRisk.get(current);
    const isRoot = current === componentId;
    const edges = adj.get(current) || [];

    for (const edge of edges) {
      if (edge.to === componentId) continue;  // never re-enqueue root

      // R2: filter only at root. R3: no filter after.
      if (isRoot && !eligibleFirstHop(changeType, edge.contract)) continue;

      // Mark Direct before relaxation (first-hop eligible edge)
      if (isRoot) isDirect.add(edge.to);

      const thisEdgeRisk = RISK_SCORE[edgeRisk(edge)];
      const newRisk = Math.min(currentRisk, thisEdgeRisk);
      const oldRisk = bestRisk.get(edge.to) || 0;

      if (newRisk > oldRisk) {
        bestRisk.set(edge.to, newRisk);
        bestPath.set(edge.to, [...bestPath.get(current), edge.to]);
        bestEvidence.set(edge.to, [...bestEvidence.get(current), edge.edgeId]);
        queue.push(edge.to);
      }
    }
  }

  // ---- Output (root excluded) ----
  const results = [];
  for (const [id, riskScore] of bestRisk.entries()) {
    if (id === componentId) continue;
    results.push({
      componentId: id,
      risk: scoreToRiskName(riskScore),
      riskScore,
      impact: isDirect.has(id) ? "Direct" : "Indirect",
      path: bestPath.get(id),
      evidence: bestEvidence.get(id),
    });
  }

  // ---- Sort: riskScore desc, componentId asc ----
  results.sort((a, b) => {
    if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
    return a.componentId.localeCompare(b.componentId);
  });

  return results;
}

module.exports = simulate;