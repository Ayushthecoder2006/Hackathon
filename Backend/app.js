const express = require("express");
const cors = require("cors");
const { randomUUID } = require("node:crypto");
const demoData = require("./services/loadData");
const { buildGraph } = require("./services/graph");
const simulate = require("./services/riskEngine");
const { validateData } = require("./services/validateData");
const { getMitigation } = require("./services/mitigation");
const { ImportError, importDataset } = require("./services/importDataset");
const { schema, values } = require("./services/datasetSchema");

const app = express();
const workbookType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const uploadTypes = [workbookType, "application/pdf"];
const datasets = new Map();
const demo = { data: demoData, graph: buildGraph(demoData) };

app.use(cors());
app.use(express.json());

app.get("/datasets/schema", (req, res) => {
    res.json({ formats: uploadTypes, sheets: schema, allowedValues: values });
});

app.post("/datasets", express.raw({ type: uploadTypes, limit: "5mb" }), async (req, res) => {
    if (!req.is(uploadTypes)) {
        return res.status(415).json({ msg: "Send an Excel .xlsx workbook or structured PDF as the request body" });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ msg: "Upload a non-empty file" });
    }

    try {
        const { data, counts } = await importDataset(req.body, req.is("application/pdf"));
        if (datasets.size >= 10) {
            return res.status(429).json({ msg: "This server has reached its 10-dataset capacity" });
        }
        const datasetId = randomUUID();
        const basePath = `/datasets/${datasetId}`;
        datasets.set(datasetId, { data, graph: buildGraph(data) });
        return res.location(basePath).status(201).json({ datasetId, basePath, counts });
    } catch (error) {
        if (error instanceof ImportError) return res.status(422).json({ msg: error.message });
        throw error;
    }
});

const routes = express.Router();
routes.get("/", (req, res, next) => {
    if (!res.locals.uploadedDataset) return next();
    res.json(validateData(res.locals.dataset.data).counts);
});

for (const collection of ["dependencies", "telemetry", "changes", "rules"]) {
    routes.get(`/${collection}`, (req, res) => res.json(res.locals.dataset.data[collection]));
}

routes.get("/components", (req, res) => {
    const { components } = res.locals.dataset.data;
    const fields = ["domain", "type", "criticality"];
    res.json(components.filter(row => fields.every(field => !req.query[field] || row[field] === req.query[field])));
});

routes.get("/components/:id", (req, res) => {
    const component = res.locals.dataset.data.components.find(row => row.component_id === req.params.id);
    if (!component) return res.status(404).json({ msg: "Component not found" });
    res.json(component);
});

for (const [route, field] of [["dependencies", "consumer_id"], ["consumers", "provider_id"]]) {
    routes.get(`/components/:id/${route}`, (req, res) => {
        const { components, dependencies } = res.locals.dataset.data;
        if (!components.some(row => row.component_id === req.params.id)) {
            return res.status(404).json({ msg: "Component not found" });
        }
        res.json(dependencies.filter(row => row[field] === req.params.id));
    });
}

routes.get("/validate", (req, res) => res.json(validateData(res.locals.dataset.data)));

routes.get("/changes/:id/mitigation", (req, res) => {
    const { changes, dependencies } = res.locals.dataset.data;
    const change = changes.find(row => row.change_id === req.params.id);
    if (!change) return res.status(404).json({ msg: "Change not found" });
    res.json(getMitigation(change, dependencies));
});

function sendSimulation(change, res) {
    const { data, graph } = res.locals.dataset;
    const { component_id, change_type } = change ?? {};
    if (typeof component_id !== "string" || !simulate.validChangeTypes.has(change_type)) {
        return res.status(400).json({ msg: "Provide a component_id and a supported change_type" });
    }
    if (!graph.has(component_id)) return res.status(404).json({ msg: "Component not found" });

    const affected = simulate(component_id, change_type, graph);
    res.json({
        ...(change.change_id ? { change_id: change.change_id } : {}),
        component_id,
        change_type,
        affected_count: affected.length,
        affected,
        mitigation: getMitigation(change, data.dependencies).recommendations
    });
}

routes.post("/simulate", (req, res) => sendSimulation(req.body, res));
routes.get("/changes/:id/simulation", (req, res) => {
    const change = res.locals.dataset.data.changes.find(row => row.change_id === req.params.id);
    if (!change) return res.status(404).json({ msg: "Change not found" });
    return sendSimulation(change, res);
});

app.use("/datasets/:datasetId", (req, res, next) => {
    const dataset = datasets.get(req.params.datasetId);
    if (!dataset) return res.status(404).json({ msg: "Dataset not found" });
    res.locals.dataset = dataset;
    res.locals.uploadedDataset = true;
    next();
}, routes);

app.use((req, res, next) => {
    res.locals.dataset = demo;
    next();
}, routes);

app.use((error, req, res, next) => {
    if (error.type === "entity.too.large") return res.status(413).json({ msg: "Uploads must be 5 MB or smaller" });
    if (error.type === "entity.parse.failed") return res.status(400).json({ msg: "Invalid JSON request body" });
    next(error);
});

if (require.main === module) {
    const port = Number(process.env.PORT || 4000);
    app.listen(port, () => console.log(`Server is running on port ${port}`));
}

module.exports = app;
