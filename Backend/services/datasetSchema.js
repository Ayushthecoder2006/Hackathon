const { validChangeTypes } = require("./riskEngine");

const schema = {
    Components: {
        requiredSheet: true,
        required: ["component_id", "name"],
        optional: ["domain", "type", "criticality", "version", "owner"]
    },
    Dependencies: {
        requiredSheet: true,
        required: ["edge_id", "consumer_id", "provider_id", "contract_type", "strength", "evidence"],
        optional: []
    },
    Telemetry: {
        requiredSheet: false,
        required: ["observation_id", "consumer_id", "provider_id"],
        optional: ["timestamp", "calls", "status", "latency_ms"]
    },
    Changes: {
        requiredSheet: false,
        required: ["change_id", "component_id", "change_type"],
        optional: ["description", "urgency"]
    },
    Rules: {
        requiredSheet: false,
        required: ["rule", "description"],
        optional: []
    }
};

const values = {
    contract_type: ["API", "Data", "Event", "Auth"],
    strength: ["Hard", "Soft", "Unknown"],
    evidence: ["Confirmed", "Observed", "Inferred"],
    change_type: [...validChangeTypes]
};

module.exports = { schema, values };
