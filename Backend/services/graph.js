const demoData = require("./loadData");

function buildGraph({ components, dependencies }) {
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
        to: consumer,
        contract: e.contract_type,
        strength: e.strength,
        evidence: e.evidence,
        edgeId: e.edge_id,
      });
    }
    return adj;
}

module.exports = buildGraph(demoData);
module.exports.buildGraph = buildGraph;
