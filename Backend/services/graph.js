const demoData = require("./loadData");

function buildGraph({ components, dependencies, telemetry = [] }) {
    const adj = new Map(components.map(component => [component.component_id, []]));
    const observedPairs = new Set(telemetry
        .filter(row => row.status === "OK" || row.status === "Retry")
        .map(row => JSON.stringify([row.provider_id, row.consumer_id])));

    // Reverse dependency rows so impact travels from provider to consumer.
    for (const edge of dependencies) {
        const provider = edge.provider_id;
        const consumer = edge.consumer_id;

        if (!adj.has(provider)) {
            throw new Error(`Unknown provider component: ${provider}`);
        }
        if (!adj.has(consumer)) {
            throw new Error(`Unknown consumer component: ${consumer}`);
        }

        // Keep the original evidence while recording corroboration from this dataset.
        const corroborated = edge.evidence === "Inferred" &&
            observedPairs.has(JSON.stringify([provider, consumer]));
        adj.get(provider).push({
            from: provider,
            to: consumer,
            contract: edge.contract_type,
            strength: edge.strength,
            evidence: edge.evidence,
            effectiveEvidence: corroborated ? "Observed" : edge.evidence,
            edgeId: edge.edge_id
        });
    }

    return adj;
}

module.exports = buildGraph(demoData);
module.exports.buildGraph = buildGraph;
