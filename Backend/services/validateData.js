const {
    components,
    dependencies,
    telemetry,
    changes,
    rules
} = require("./loadData");

function validateData() {
    const errors = [];

    function checkIds(rows, key, sheet) {
        const seen = new Set();

        for (const [index, row] of rows.entries()) {
            const id = row[key];

            if (id == null || String(id).trim() === "") {
                errors.push(`${sheet}: record ${index + 1} is missing ${key}`);
                continue;
            }

            if (seen.has(id)) {
                errors.push(`${sheet}: duplicate ${key} "${id}"`);
            }

            seen.add(id);
        }

        return seen;
    }

    const componentIds = checkIds(components, "component_id", "Components");
    checkIds(dependencies, "edge_id", "Dependencies");
    checkIds(telemetry, "observation_id", "Telemetry");
    checkIds(changes, "change_id", "Changes");
    checkIds(rules, "rule", "Rules");

    function checkComponent(row, field, recordId) {
        const id = row[field];

        if (!componentIds.has(id)) {
            errors.push(`${recordId}: ${field} "${id ?? ""}" has no matching component`);
        }
    }

    for (const edge of dependencies) {
        checkComponent(edge, "consumer_id", edge.edge_id);
        checkComponent(edge, "provider_id", edge.edge_id);
    }

    for (const observation of telemetry) {
        checkComponent(observation, "consumer_id", observation.observation_id);
        checkComponent(observation, "provider_id", observation.observation_id);
    }

    for (const change of changes) {
        checkComponent(change, "component_id", change.change_id);
    }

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

module.exports = { validateData };