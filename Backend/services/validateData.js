/*
 * This file checks whether the data loaded from Excel is internally consistent.
 *
 * It checks two things:
 *
 * 1. Each record has an ID, and that ID is unique within its own sheet.
 *    For example, two components should never both use "S036".
 *
 * 2. Every reference to a component points to an ID in the Components sheet.
 *    For example, if dependency L060 says that S033 uses S036, both S033 and
 *    S036 must exist. Otherwise, the graph cannot connect them correctly.
 *
 * We collect errors so the person fixing the workbook can see multiple
 * problems in a single response.
 */

// loadData.js reads the workbook and exports each sheet as an array of
// objects. We pull the five arrays we need out of that exported object.
const demoData = require("./loadData");

function validateData(data = demoData) {
    const {
        components,
        dependencies,
        telemetry,
        changes,
        rules
    } = data;

    // Each call starts with a fresh list. The helper functions below add
    // messages to this same array whenever they find a problem.
    const errors = [];

    /*
     * This helper checks the unique ID column for any sheet.
     *
     * rows  = the array of records from the sheet
     * key   = the name of the ID field, such as "component_id"
     * sheet = the sheet's name, which we include in error messages
     *
     * We pass in key because each sheet uses a different name for its ID.
     */
    function checkIds(rows, key, sheet) {
        // A Set keeps unique values and lets us quickly check whether an ID
        // has already appeared. Each sheet gets its own Set.
        const seen = new Set();

        // entries() gives us both the array index and the record at that index.
        // We add 1 to the index in the message so the first record is record 1.
        for (const [index, row] of rows.entries()) {
            // Use brackets because key is a variable. If key is "edge_id",
            // row[key] reads the same field as row.edge_id.
            const id = row[key];

            // id == null catches both null and undefined. The trim() check
            // also catches an empty string or a string containing only spaces.
            // trim() is used here only to check whether the ID is blank.
            if (id == null || String(id).trim() === "") {
                errors.push(`${sheet}: record ${index + 1} is missing ${key}`);

                // Skip the remaining checks for this record because it has
                // no usable ID to compare or store.
                continue;
            }

            // If the ID is already in the Set, another row used it first.
            if (seen.has(id)) {
                errors.push(`${sheet}: duplicate ${key} "${id}"`);
            }

            // A Set stores each value only once, even if add() is called
            // again for a duplicate.
            seen.add(id);
        }

        // We reuse the Components Set below to look up referenced IDs.
        return seen;
    }

    // Save the set of component IDs. Other tables reference these IDs.
    const componentIds = checkIds(components, "component_id", "Components");

    // Check the unique identifier for every other sheet. These calls add
    // any missing-ID or duplicate-ID errors to the same errors array.
    checkIds(dependencies, "edge_id", "Dependencies");
    checkIds(telemetry, "observation_id", "Telemetry");
    checkIds(changes, "change_id", "Changes");
    checkIds(rules, "rule", "Rules");

    /*
     * This helper checks that a field points to an existing component.
     *
     * Example:
     *   row      = { edge_id: "L060", provider_id: "S999", ... }
     *   field    = "provider_id"
     *   recordId = "L060"
     *
     * If S999 is missing from Components, the message identifies both
     * the record to fix (L060) and the field causing the problem.
     */
    function checkComponent(row, field, recordId) {
        const id = row[field];

        // has() checks for an exact match in the Set. For example,
        // "S036" and "S036 " are treated as different values.
        if (!componentIds.has(id)) {
            // id ?? "" displays an empty value if the field is null or
            // undefined, so the message also makes sense for missing fields.
            errors.push(`${recordId}: ${field} "${id ?? ""}" has no matching component`);
        }
    }

    // A dependency connects a consumer to a provider. Check both ends.
    for (const edge of dependencies) {
        checkComponent(edge, "consumer_id", edge.edge_id);
        checkComponent(edge, "provider_id", edge.edge_id);
    }

    // A telemetry observation also describes a consumer-provider pair.
    // Use observation_id in the error so we can find that particular record.
    for (const observation of telemetry) {
        checkComponent(observation, "consumer_id", observation.observation_id);
        checkComponent(observation, "provider_id", observation.observation_id);
    }

    // A proposed change targets one component. Check that it exists before
    // the simulation tries to use it as the starting point in the graph.
    for (const change of changes) {
        checkComponent(change, "component_id", change.change_id);
    }

    // The GET /validate route sends this object as JSON.
    // counts shows how many records loaded, including rows that had errors.
    // valid is true only when all the checks above produced zero errors.
    return {
        valid: errors.length === 0,
        counts: {
            components: components.length,
            dependencies: dependencies.length,
            telemetry: telemetry.length,
            changes: changes.length,
            rules: rules.length
        },
        errors
    };
}

// Export the function so app.js can call it from the /validate route.
// Import it with: const { validateData } = require("./services/validateData");
module.exports = { validateData };