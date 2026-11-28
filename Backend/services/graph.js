// services/graph.js — reverse adjacency Map: provider → [consumers]
// R1: Excel says consumer→provider; impact flows provider→consumer.

const { components, dependencies } = require("./loadData");

const adj = new Map();

// Init all 60 components (even with no outgoing edges)
for (const c of components) {
  adj.set(c.component_id, []);
}

// Fill edges (reversed: provider → consumer)
for (const e of dependencies) {
  const provider = e.provider_id;
  const consumer = e.consumer_id;

  if (!adj.has(provider)) {
    throw new Error(`Unknown provider component: ${provider}`);
  }
  if (!adj.has(consumer)) {
    throw new Error(`Unknown consumer component: ${consumer}`);
  }

  adj.get(provider).push({
    from: provider, 
    to: consumer,
    contract: e.contract_type,
    strength: e.strength,
    evidence: e.evidence,
    edgeId: e.edge_id,
  });
}

module.exports = adj;