/*
 * This file suggests what engineers should test before changing a service.
 * Example:
 *   Checkout depends on Payment's API.
 *   Payment is the provider because it supplies the API.
 *   Checkout is the consumer because it uses the API.
 *
 *   If Payment becomes unavailable, this file can recommend testing how
 *   Checkout handles a timeout when it tries to call Payment.
 *
 * This file looks at direct consumers, one dependency away from the changed
 * service. The graph engine follows those connections further to find indirect
 * consumers, such as Orders if it depends on Checkout.
 */
// loadData.js reads the Excel workbook and exports its tables.
// We only need the Dependencies table here. Each row describes one connection
// using fields like provider_id, consumer_id, contract_type, and evidence.
const { dependencies } = require("./loadData");
/*
 * Translate a proposed change into the type of dependency it affects.
 *
 * For example, "Schema incompatible" is the change selected by the user.
 * "Data" is the corresponding contract_type in the Dependencies sheet.
 *
 * "Unavailable" is handled separately. If the entire provider goes offline,
 * any of its direct connections may be affected, regardless of contract type.
 */
const contractByChange = {
    "API incompatible": "API",
    "Schema incompatible": "Data",
    "Event incompatible": "Event",
    "Auth incompatible": "Auth"
};
/*
 * These are the test recommendations for compatibility changes. The
 * provider is still available, but something about its contract has changed.
 * For an API change, for example, we want to see whether the consumer's
 * existing requests still work with the updated API.
 */
const actionByContract = {
    API: "Test the consumer against the changed API before rollout.",
    Data: "Test the consumer with both the old and new data schemas.",
    Event: "Replay a sample event with the new format in a test environment.",
    Auth: "Test the consumer's login and token validation with the changed provider."
};

/*
 * These recommendations are for an outage scenario. Here we want to see
 * how the consumer behaves when the provider is unavailable and, where
 * relevant, how the consumer recovers once the provider returns.
 */
const outageActionByContract = {
    API: "Test how the consumer handles a timeout when the provider is offline.",
    Data: "Test how the consumer behaves when the provider's data is unavailable.",
    Event: "Pause event delivery in a test environment and verify recovery after delayed events arrive.",
    Auth: "Test how the consumer handles authentication when the provider is offline."
};

/*
 * The Express route passes one proposed change into this function.
 *
 * A change from the workbook contains values such as:
 *   change_id: "CH001"
 *   component_id: "S036"
 *   change_type: "Unavailable"
 *
 * The function returns the change details and one recommendation per
 * matching dependency edge. Express can send that object to the frontend
 * with res.json().
 */
function getMitigation(change, edges = dependencies) {
    // An uploaded dataset passes its own edges. The demo uses the workbook by default.
    // The outage flag controls both which edges we keep and which test
    // recommendations we use later.
    const unavailable = change.change_type === "Unavailable";

    // For "API incompatible", this gives us "API".
    // For "Unavailable", this is undefined because the change affects
    // every direct contract type, so we do not need a lookup value.
    const changedContract = contractByChange[change.change_type];

    /*
     * filter() keeps only dependency rows that pass both checks:
     *
     * 1. The changed component must be the provider on this edge. If S036
     *    changes, we want services that rely on S036.
     *
     * 2. Either the provider is unavailable, or the edge's contract type
     *    matches the change. An API incompatibility keeps API edges.
     *    An outage keeps API, Data, Event, and Auth edges.
     */
    const directEdges = edges.filter(edge =>
        edge.provider_id === change.component_id &&
        (unavailable || edge.contract_type === changedContract)
    );

    // Choose the recommendation table once. Each edge then uses its own
    // contract_type to select a message from that table.
    const actions = unavailable ? outageActionByContract : actionByContract;

    /*
     * map() converts every matching dependency row into a recommendation.
     * The recommendations are per edge because one consumer can depend on
     * the same provider through more than one contract.
     */
    const recommendations = directEdges.map(edge => {
        // Start a fresh list of test steps for this specific edge.
        const steps = [];

        // Inferred means the connection was deduced from available evidence.
        // Unknown means the dependency strength is unclear.
        // If either applies, ask the owner to verify the connection first.
        if (edge.evidence === "Inferred" || edge.strength === "Unknown") {
            steps.push("Confirm this dependency with the consumer's owner before rollout.");
        }

        // Look up the specific test for this contract. The || operator
        // supplies a general test if there is no matching message.
        steps.push(actions[edge.contract_type] ||
            "Test the consumer against the proposed provider change.");

        // Include the edge ID and metadata so the frontend can show which
        // dependency led to the recommendation and what evidence supports it.
        return {
            edge_id: edge.edge_id,
            consumer_id: edge.consumer_id,
            contract_type: edge.contract_type,
            strength: edge.strength,
            evidence: edge.evidence,
            steps
        };
    });

    // Return the input change details alongside the suggestions.
    // If no edges match, recommendations is an empty array.
    return {
        change_id: change.change_id,
        component_id: change.component_id,
        change_type: change.change_type,
        scope: "Direct consumers listed in Dependencies",
        recommendations
    };
}

// Export an object with a getMitigation property so app.js can import it
// using: const { getMitigation } = require("./services/mitigation");
module.exports = { getMitigation };