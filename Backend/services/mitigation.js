const { dependencies } = require("./loadData");

const contractByChange = {
    "API incompatible": "API",
    "Schema incompatible": "Data",
    "Event incompatible": "Event",
    "Auth incompatible": "Auth"
};

const actionByContract = {
    API: "Test the consumer against the changed API before rollout.",
    Data: "Test the consumer with both the old and new data schemas.",
    Event: "Replay a sample event with the new format in a test environment.",
    Auth: "Test the consumer's login and token validation with the changed provider."
};

const outageActionByContract = {
    API: "Test how the consumer handles a timeout when the provider is offline.",
    Data: "Test how the consumer behaves when the provider's data is unavailable.",
    Event: "Pause event delivery in a test environment and verify recovery after delayed events arrive.",
    Auth: "Test how the consumer handles authentication when the provider is offline."
};

function getMitigation(change) {
    const unavailable = change.change_type === "Unavailable";
    const changedContract = contractByChange[change.change_type];

    const directEdges = dependencies.filter(edge =>
        edge.provider_id === change.component_id &&
        (unavailable || edge.contract_type === changedContract)
    );

    const actions = unavailable ? outageActionByContract : actionByContract;

    const recommendations = directEdges.map(edge => {
        const steps = [];

        if (edge.evidence === "Inferred" || edge.strength === "Unknown") {
            steps.push("Confirm this dependency with the consumer's owner before rollout.");
        }

        steps.push(actions[edge.contract_type] ||
            "Test the consumer against the proposed provider change.");

        return {
            edge_id: edge.edge_id,
            consumer_id: edge.consumer_id,
            contract_type: edge.contract_type,
            strength: edge.strength,
            evidence: edge.evidence,
            steps
        };
    });

    return {
        change_id: change.change_id,
        component_id: change.component_id,
        change_type: change.change_type,
        scope: "Direct consumers listed in Dependencies",
        recommendations
    };
}

module.exports = { getMitigation };