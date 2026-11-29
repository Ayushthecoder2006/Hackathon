import PagedList from "./PagedList.jsx";
import axios from "axios";
import { useEffect, useMemo, useRef, useState } from "react";
import TopologyGraph from "./TopologyGraph.jsx";
import { getTopology, getTrace } from "./topology.js";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:4000",
    timeout: 20000
});
const mediaTypes = {
    pdf: "application/pdf",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
};
const changeTypes = ["Unavailable", "API incompatible", "Schema incompatible", "Event incompatible", "Auth incompatible"];

function errorMessage(error) {
    if (!axios.isAxiosError(error)) return error.message;
    if (typeof error.response?.data?.msg === "string") return error.response.data.msg;
    if (error.code === "ECONNABORTED") return "The backend took too long to respond. Try again.";
    if (!error.response) return "Could not reach the backend. Check that it is running.";
    return `Request failed (HTTP ${error.response.status}).`;
}

async function readDataset(basePath, name, signal) {
    const collections = ["components", "dependencies", "telemetry", "changes", "rules"];
    const responses = await Promise.all(collections.map(key => api.get(`${basePath}/${key}`, { signal })));
    return { basePath, name, ...Object.fromEntries(collections.map((key, index) => [key, responses[index].data])) };
}

function ConnectionList({ title, connections, neighborKey, graph, select }) {
    return <details className="connections" open>
        <summary>{title} <span>{connections.length}</span></summary>
        {connections.length === 0 ? <p className="secondary">None found.</p> : <PagedList className="notes" items={connections}>{edge => <li key={edge.edge_id}>
                <button className="connection-button" type="button" onClick={() => select(edge[neighborKey])}>
                    {graph.get(edge[neighborKey])?.name || edge[neighborKey]} <span aria-hidden="true">↗</span>
                </button>
                <p>{edge.contract_type} · {edge.strength} · {edge.evidence} · {edge.edge_id}</p>
            </li>}</PagedList>}
    </details>;
}

function Report({ node, trace, graph, result, telemetry, topology, select, simulating }) {
    const affected = useMemo(() => {
        const hop = row => trace.downstream.get(row.componentId) ?? Infinity;
        return [...(result?.affected || [])].sort((a, b) => hop(a) - hop(b) || b.riskScore - a.riskScore);
    }, [result, trace]);

    const heading = useRef(null);
    useEffect(() => {
        if (result?.openReport) heading.current?.focus();
    }, [result]);

    return <aside className="report" aria-label="Selected service details">
        <h2>{node.name}</h2>
        <p className="secondary">{trace.upstream.size.toLocaleString()} upstream · {trace.downstream.size.toLocaleString()} downstream</p>
        {simulating && <p role="status">Calculating paths and risk…</p>}
        {node && <dl className="metadata">
            <div><dt>ID</dt><dd>{node.component_id}</dd></div>
            {[["Domain", node.domain], ["Type", node.type], ["Criticality", node.criticality], ["Owner", node.owner], ["Version", node.version]]
                .filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        {result && <>
            <h3 id="risk-paths" ref={heading} tabIndex={-1}>Risk paths <span>{affected.length.toLocaleString()}</span></h3>
            {affected.length === 0 && <p className="secondary">No consumers match this change.</p>}
            <PagedList key={result.runNumber} controlsFirst className="results" items={affected}>{row => <li key={row.componentId}>
                    <div><strong>{graph.get(row.componentId)?.name || row.componentId}</strong>
                        <span className={`risk ${row.risk.toLowerCase()}`}>{row.risk} · {row.riskScore}/3</span></div>
                    <small>{row.impact} · {row.path.length - 1} path hop{row.path.length === 2 ? "" : "s"}</small>
                    <p>Strongest path · {row.path.join(" → ")}</p>
                    <small>Evidence {row.evidence.join(", ")}</small>
                </li>}</PagedList>
            {result.mitigation?.length > 0 && <details><summary>Mitigation ({result.mitigation.length})</summary>
                <PagedList className="notes" items={result.mitigation}>{item => <li key={item.edge_id}><strong>{item.consumer_id} · {item.edge_id}</strong><p>{item.steps.join(" ")}</p></li>}</PagedList>
            </details>}
        </>}
        {node && <>
            <ConnectionList title="Direct providers" connections={topology.incoming.get(node.component_id) || []} neighborKey="provider_id" graph={graph} select={select} />
            <ConnectionList title="Direct consumers" connections={topology.outgoing.get(node.component_id) || []} neighborKey="consumer_id" graph={graph} select={select} />
        </>}
        {node && <details>
            <summary>Telemetry ({telemetry.length})</summary>
            <PagedList className="notes" items={telemetry}>{row => <li key={row.observation_id}>
                <strong>{row.consumer_id} → {row.provider_id}</strong>
                <p>{[row.timestamp, row.status, row.latency_ms == null ? "" : `${row.latency_ms} ms`, row.calls == null ? "" : `${row.calls} calls`].filter(Boolean).join(" · ")}</p>
            </li>}</PagedList>
        </details>}
    </aside>;
}

function ComponentPicker({ components, selected, select }) {
    const [query, setQuery] = useState("");
    const options = useMemo(() => {
        if (components.length <= 200) return components;
        const term = query.trim().toLowerCase();
        const matches = [];
        for (const item of components) {
            if ((item.component_id + " " + item.name).toLowerCase().includes(term)) matches.push(item);
            if (matches.length === 50) break;
        }
        const chosen = components.find(item => item.component_id === selected);
        if (chosen && !matches.includes(chosen)) matches.unshift(chosen);
        return matches;
    }, [components, selected, query]);
    return <label>Component
        {components.length > 200 && <input type="search" aria-label="Filter services by name or ID"
            placeholder="Search all services by name or ID" value={query} onChange={event => setQuery(event.target.value)} />}
        <select aria-label="Component" value={selected} onChange={event => select(event.target.value)}>
            <option value="">Choose or click a service</option>
            {options.map(item => <option key={item.component_id} value={item.component_id}>{item.name} ({item.component_id})</option>)}
        </select>
    </label>;
}

export default function App() {
    const fileInput = useRef(null);
    const completedRuns = useRef(0);
    const simulationRequest = useRef(null);
    const [dataset, setDataset] = useState(null);
    const [selected, setSelected] = useState("");
    const [changeType, setChangeType] = useState("Unavailable");
    const [busy, setBusy] = useState(true);
    const [simulating, setSimulating] = useState(false);
    const [error, setError] = useState("");
    const [result, setResult] = useState(null);

    useEffect(() => {
        const controller = new AbortController();
        readDataset("", "Demo workbook", controller.signal)
            .then(data => { if (!controller.signal.aborted) setDataset(data); })
            .catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); })
            .finally(() => { if (!controller.signal.aborted) setBusy(false); });
        return () => controller.abort();
    }, []);

    const graph = useMemo(() => new Map(dataset?.components.map(node => [node.component_id, node])), [dataset]);
    const topology = useMemo(() => dataset && getTopology(dataset.components, dataset.dependencies), [dataset]);
    const trace = useMemo(() => topology && getTrace(topology, selected), [topology, selected]);
    const risks = useMemo(() => new Map(result?.affected.map(row => [row.componentId, row.risk])), [result]);
    const evidence = useMemo(() => new Set(result?.affected.flatMap(row => row.evidence)), [result]);

    function resetSimulation() {
        simulationRequest.current?.abort();
        simulationRequest.current = null;
        setSimulating(false);
        setResult(null);
        setError("");
    }

    function select(id, type = changeType) {
        resetSimulation();
        setSelected(id);
        setChangeType(type);
        if (id) simulate(id, type);
    }

    async function load(file) {
        resetSimulation();
        setBusy(true);
        try {
            let basePath = "";
            if (file) {
                const mediaType = mediaTypes[file.name.split(".").at(-1).toLowerCase()];
                if (!mediaType) throw new Error("Choose an .xlsx or .pdf file.");
                if (file.size === 0) throw new Error("The selected file is empty.");
                if (file.size > 5 * 1024 * 1024) throw new Error("Choose a file that is 5 MB or smaller.");
                const response = await api.post("/datasets", file, { headers: { "Content-Type": mediaType } });
                basePath = response.data.basePath;
            }
            const data = await readDataset(basePath, file?.name || "Demo workbook");
            resetSimulation();
            setSelected("");
            setDataset(data);
        } catch (error) {
            setError(errorMessage(error));
        } finally {
            setBusy(false);
        }
    }

    async function simulate(id, type, openReport = false) {
        if (!id || !dataset) return;
        simulationRequest.current?.abort();
        const controller = new AbortController();
        simulationRequest.current = controller;
        setError("");
        setSimulating(true);
        try {
            const response = await api.post(`${dataset.basePath}/simulate`, {
                component_id: id,
                change_type: type
            }, { signal: controller.signal });
            if (simulationRequest.current === controller) {
                completedRuns.current += 1;
                setResult({ ...response.data, runNumber: completedRuns.current, openReport });
            }
        } catch (error) {
            if (simulationRequest.current === controller) setError(errorMessage(error));
        } finally {
            if (simulationRequest.current === controller) {
                simulationRequest.current = null;
                setSimulating(false);
            }
        }
    }

    const shownTelemetry = dataset?.telemetry.filter(row => row.consumer_id === selected || row.provider_id === selected) || [];

    return <main className="workspace">
        <header className="topbar">
            <div className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /><i /></span><strong>Before It Breaks</strong></div>
            <div className="toolbar">
                <button type="button" className="secondary-button" disabled={busy} onClick={() => load()}>Load demo</button>
                <button type="button" className="primary-button" disabled={busy} onClick={() => fileInput.current.click()}>{busy ? "Loading…" : "↑ Upload dataset"}</button>
                <input ref={fileInput} type="file" hidden accept=".xlsx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={event => { const file = event.target.files[0]; event.target.value = ""; if (file) load(file); }} />
            </div>
        </header>
        <section className="intro">
            <div><h1>Impact simulator</h1><p>Trace dependencies and see what a proposed change could affect.</p></div>
            {dataset && <div className="dataset-summary" aria-live="polite"><strong>{dataset.name}</strong>
                <span>{dataset.components.length} services <i /> {dataset.dependencies.length} dependencies</span></div>}
        </section>
        {error && <p className="alert" role="alert">{error}</p>}
        {dataset && <>
            <form className="controls" onSubmit={event => { event.preventDefault(); simulate(selected, changeType, true); }}>
                <ComponentPicker key={dataset.basePath} components={dataset.components} selected={selected} select={select} />
                <label>Change type<select value={changeType} onChange={event => select(selected, event.target.value)}>
                    {changeTypes.map(type => <option key={type}>{type}</option>)}
                </select></label>
                <button className="primary-button run" disabled={!selected || busy || simulating}>{simulating ? "Simulating…" : "Run simulation →"}</button>
                {selected && <button className="secondary-button clear" type="button" onClick={() => select("")}>Clear selection</button>}
            </form>
            {result && <p className="alert" role="status">
                Run {result.runNumber} complete · {result.component_id} · {result.change_type} · {result.affected.length.toLocaleString()} affected services.{" "}
                <a className="note-button" href="#risk-paths">View risk paths</a>
            </p>}
            <div className={selected ? "main-grid" : "main-grid graph-only"}>
                <TopologyGraph key={dataset.basePath} {...{ components: dataset.components, dependencies: dataset.dependencies, topology, trace, selected, select, risks, evidence }} />
                {selected && <Report key={dataset.basePath + ":" + selected} node={graph.get(selected)} {...{ trace, graph, result, telemetry: shownTelemetry, topology, select, simulating }} />}
            </div>
            <details className="dataset-notes"><summary>Dataset notes <span>{dataset.rules.length} rules · {dataset.changes.length} saved changes</span></summary>
                <div className="note-columns">
                    <div><h3>Rules</h3><PagedList className="notes" items={dataset.rules}>{row => <li key={row.rule}><strong>{row.rule}</strong><p>{row.description}</p></li>}</PagedList></div>
                    <div><h3>Saved changes</h3><PagedList className="notes" items={dataset.changes}>{row => <li key={row.change_id}>
                        <button type="button" className="note-button" onClick={() => select(row.component_id, row.change_type)}>{row.change_id} · {row.component_id} · {row.change_type}</button>
                        {row.description && <p>{row.description}</p>}
                    </li>}</PagedList></div>
                </div>
            </details>
        </>}
        {!dataset && !busy && <p className="alert">Upload an Excel workbook or structured PDF to begin.</p>}
    </main>;
}
