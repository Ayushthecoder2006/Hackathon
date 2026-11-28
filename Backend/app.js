const express = require("express");
const cors = require("cors");
const {
    components,
    dependencies,
    telemetry,
    changes,
    rules
} = require("./services/loadData");
const { validateData } = require("./services/validateData");
const { getMitigation } = require("./services/mitigation");
const app = express();
app.use(cors());
app.use(express.json());
console.log(components.length);
console.log(dependencies.length);
console.log(telemetry.length);
console.log(changes.length);
console.log(rules.length);

// This part is for the different components of our project
app.get("/dependencies", (req, res) => {
    res.status(200).json(dependencies);
});

app.get("/telemetry", (req, res) => {
    res.status(200).json(telemetry);
});

app.get("/changes", (req, res) => {
    res.status(200).json(changes);
});

app.get("/rules", (req, res) => {
    res.status(200).json(rules);
});

// Fetching by perticular idies
app.get("/components/:id", (req, res) => {
    const { id } = req.params;
    const data = components.find(
        c => c.component_id === id
    );
    if (!data) {
        return res.status(404).json({
            msg: "Component not found"
        });
    }
    res.status(200).json(data);
});
app.get("/components/:id/dependencies", (req, res) => {
    const { id } = req.params;

    const component = components.find(
        c => c.component_id === id
    );

    if (!component) {
        return res.status(404).json({
            msg: "Component not found"
        });
    }

    const data = dependencies.filter(
        d => d.consumer_id === id
    );

    res.status(200).json(data);
});
app.get("/components/:id/consumers", (req, res) => {
    const { id } = req.params;

    const component = components.find(
        c => c.component_id === id
    );

    if (!component) {
        return res.status(404).json({
            msg: "Component not found"
        });
    }

    const data = dependencies.filter(
        d => d.provider_id === id
    );

    res.status(200).json(data);
});
app.get("/components", (req, res) => {
    const { domain, type, criticality } = req.query;

    let data = components;

    if (domain) {
        data = data.filter(c => c.domain === domain);
    }

    if (type) {
        data = data.filter(c => c.type === type);
    }

    if (criticality) {
        data = data.filter(c => c.criticality === criticality);
    }

    res.status(200).json(data);
});
app.get("/validate", (req, res) => {
    res.json(validateData());
});
app.get("/components", (req, res) => {
    res.status(200).json(components);
});
app.get("/changes/:id/mitigation", (req, res) => {
    const change = changes.find(c => c.change_id === req.params.id);

    if (!change) {
        return res.status(404).json({ msg: "Change not found" });
    }

    res.json(getMitigation(change));
});
app.listen(4000, () => {
    console.log("Server is running");
});

