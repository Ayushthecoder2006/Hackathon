import { useEffect, useMemo, useRef, useState } from "react";
import { CARD_HEIGHT, CARD_WIDTH, getLayout, getTopology } from "./topology.js";

const FIT_PADDING = 40;
const HUD_ROOM = 46;
const MAX_FIT = 1.3;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2.4;
const STEP = 1.2;

function edgePath(from, to) {
    const endY = to.y + CARD_HEIGHT / 2;
    const startY = from.y + CARD_HEIGHT / 2;
    if (from === to) {
        const x = from.x + CARD_WIDTH;
        return `M ${x} ${startY + 9} C ${x + 43} ${startY + 36}, ${x + 43} ${startY - 36}, ${x} ${startY - 9}`;
    }
    if (from.x === to.x) {
        const x = from.x + CARD_WIDTH;
        const bend = x + 24 + Math.min(15, Math.abs(endY - startY) / 20);
        return `M ${x} ${startY} C ${bend} ${startY}, ${bend} ${endY}, ${x} ${endY}`;
    }
    const forward = from.x < to.x;
    const start = from.x + (forward ? CARD_WIDTH : 0);
    const end = to.x + (forward ? 0 : CARD_WIDTH);
    const bend = (start + end) / 2;
    return `M ${start} ${startY} C ${bend} ${startY}, ${bend} ${endY}, ${end} ${endY}`;
}

export default function TopologyGraph({ components, dependencies, topology, trace, selected, select, risks, evidence }) {
    const [overviewFor, setOverviewFor] = useState(null);
    const [factor, setFactor] = useState(1);
    const [hovered, setHovered] = useState(null);
    const [expanded, setExpanded] = useState(false);
    const [box, setBox] = useState({ width: 0, height: 0 });
    const viewport = useRef(null);
    const stage = useRef(null);
    const focus = Boolean(selected && overviewFor !== selected);
    const large = components.length > 200 || dependencies.length > 800;
    const [requestedPage, setPage] = useState(0);
    const candidates = useMemo(() => {
        if (!large || !focus) return components;
        const distance = id => Math.min(trace.downstream.get(id) ?? Infinity, trace.upstream.get(id) ?? Infinity);
        return components.filter(node => node.component_id !== selected && Number.isFinite(distance(node.component_id)))
            .sort((a, b) => distance(a.component_id) - distance(b.component_id));
    }, [components, large, focus, trace, selected]);
    const pageSize = focus ? 59 : 60;
    const pages = large ? Math.max(1, Math.ceil(candidates.length / pageSize)) : 1;
    const page = Math.min(requestedPage, pages - 1);
    const view = useMemo(() => {
        if (!large) return { nodes: components, edges: dependencies, topology };
        const nodes = candidates.slice(page * pageSize, (page + 1) * pageSize);
        if (focus) nodes.unshift(components.find(node => node.component_id === selected));
        const ids = new Set(nodes.map(node => node.component_id));
        const edges = nodes.flatMap(node => (topology.outgoing.get(node.component_id) || [])
            .filter(edge => ids.has(edge.consumer_id)));
        return { nodes, edges, topology: getTopology(nodes, edges) };
    }, [large, components, dependencies, topology, candidates, page, pageSize, focus, selected]);
    const { columns, points, width, height } = useMemo(() =>
        getLayout(view.nodes, view.topology, trace, selected, focus), [view, trace, selected, focus]);
    const connected = id => id === selected || trace?.downstream.has(id) || trace?.upstream.has(id);
    const inspected = points.has(hovered) ? hovered : null;
    const inspectedNode = view.nodes.find(node => node.component_id === inspected);
    const providers = new Set(topology.incoming.get(inspected)?.map(edge => edge.provider_id));
    const consumers = new Set(topology.outgoing.get(inspected)?.map(edge => edge.consumer_id));

    // The graph always starts "fitted": scaled so every node is inside the frame. Zoom buttons work relative to that.
    const fit = box.width && box.height ? Math.min(MAX_FIT, (box.width - FIT_PADDING) / width, (box.height - FIT_PADDING - HUD_ROOM) / height) : 1;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit * factor));

    function lineClass(edge) {
        if (inspected) {
            if (edge.provider_id === inspected) return "downstream";
            if (edge.consumer_id === inspected) return "upstream";
            return "muted";
        }
        if (evidence.has(edge.edge_id)) return "evidence";
        if (!selected) return "";
        return connected(edge.provider_id) && connected(edge.consumer_id) ? "active" : "muted";
    }

    function nodeClass(id) {
        if (!inspected) return selected && !connected(id) ? " faded" : "";
        if (id === inspected) return " hovered";
        if (providers.has(id) && consumers.has(id)) return " cyclic";
        if (providers.has(id)) return " upstream";
        if (consumers.has(id)) return " downstream";
        return " faded";
    }

    useEffect(() => {
        const surface = viewport.current;
        if (!surface) return;
        const node = surface.querySelector('[aria-pressed="true"]');
        surface.scrollTo({
            left: focus && node ? Math.max(0, (node.offsetLeft + CARD_WIDTH / 2) * zoom - surface.clientWidth / 2) : 0,
            top: 0
        });
    }, [focus, selected, zoom]);

    // offsetWidth/offsetHeight include scrollbars, so measuring never feeds back into itself.
    useEffect(() => {
        const surface = viewport.current;
        if (!surface) return;
        const measure = () => setBox(previous =>
            previous.width === surface.offsetWidth && previous.height === surface.offsetHeight
                ? previous
                : { width: surface.offsetWidth, height: surface.offsetHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(surface);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!expanded) return;
        const onKey = event => { if (event.key === "Escape") setExpanded(false); };
        const previous = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = previous;
        };
    }, [expanded]);

    function changeView(all) {
        setFactor(1);
        setPage(0);
        setOverviewFor(all ? selected : null);
    }

    function changeZoom(direction) {
        setFactor(currentFactor => {
            const currentZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fit * currentFactor));
            const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, currentZoom * direction));
            return nextZoom / fit;
        });
    }

    // The cursor "lamp" is driven by CSS variables so moving the mouse never re-renders the graph.
    function moveLamp(event) {
        const surface = stage.current;
        if (!surface) return;
        const rect = surface.getBoundingClientRect();
        surface.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        surface.style.setProperty("--my", `${event.clientY - rect.top}px`);
    }

    function dimLamp() {
        stage.current?.style.setProperty("--mx", "-400px");
        stage.current?.style.setProperty("--my", "-400px");
    }

    function tintLamp(color) {
        if (color) stage.current?.style.setProperty("--lamp", color);
        else stage.current?.style.removeProperty("--lamp");
    }

    return (
        <section className={`graph-panel${expanded ? " expanded" : ""}`} aria-labelledby="graph-heading">
            <div className="panel-heading">
                <div><h2 id="graph-heading">Dependency graph</h2><p>Arrows follow impact from provider to consumer.</p></div>
                <div className="panel-tools">
                    <div className="graph-actions">
                        <button type="button" aria-pressed={!focus} onClick={() => changeView(true)}>Overview</button>
                        <button type="button" aria-pressed={focus} disabled={!selected} onClick={() => changeView(false)}>Focus</button>
                    </div>
                    <button type="button" className="expand-button" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>
                        {expanded ? "Close full view" : "Full view"}
                    </button>
                </div>
            </div>
            {large && <div className="page-controls">
                <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
                <span>Page {page + 1} / {pages} · {view.nodes.length} services · {Math.min(800, view.edges.length)} of {view.edges.length} links on page</span>
                <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>}
            <div className="graph-stage" ref={stage} onPointerMove={moveLamp} onPointerLeave={dimLamp}>
                <div className="stage-grid" aria-hidden="true" />
                <div className="stage-glow" aria-hidden="true" />
                <div className="graph-viewport" ref={viewport} tabIndex={0} aria-label="Scrollable graph">
                    <div className="graph-space" style={{ width: width * zoom, height: height * zoom }}>
                        <div className="graph-world" style={{ width, height, transform: `scale(${zoom})` }}>
                            <svg className="edge-layer" width={width} height={height} aria-hidden="true">
                                <defs>
                                    <marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                                        <path d="M 0 0 L 7 3.5 L 0 7 z" fill="context-stroke" />
                                    </marker>
                                </defs>
                                {view.edges.slice(0, 800).map(edge => {
                                    const from = points.get(edge.provider_id);
                                    const to = points.get(edge.consumer_id);
                                    if (!from || !to) return null;
                                    const state = lineClass(edge);
                                    const d = edgePath(from, to);
                                    return <g key={edge.edge_id}>
                                        <path className={`edge ${state} ${edge.strength !== "Hard" || edge.evidence === "Inferred" ? "dashed" : ""}`}
                                            d={d} markerEnd="url(#arrow)" />
                                        {!large && state && state !== "muted" && <path className={`edge-flow ${state}`} d={d} />}
                                    </g>;
                                })}
                            </svg>
                            {columns.map((column, index) => <div key={index} className="graph-column" style={{ left: column.x, width: CARD_WIDTH }}>{column.label}</div>)}
                            {view.nodes.map(node => {
                                const id = node.component_id;
                                const point = points.get(id);
                                if (!point) return null;
                                const risk = risks.get(id);
                                const color = topology.colors.get(node.domain || "Unspecified");
                                const hop = Math.min(12, trace?.downstream.get(id) ?? 0);
                                return <button type="button" key={id}
                                    className={`graph-node${id === selected ? " selected" : ""}${nodeClass(id)}${risk ? ` risk-${risk.toLowerCase()}` : ""}`}
                                    aria-pressed={id === selected}
                                    title={`${node.name} (${id})${risk ? ` · ${risk} risk` : ""}`}
                                    style={{
                                        left: point.x, top: point.y, width: CARD_WIDTH, height: CARD_HEIGHT,
                                        "--node-color": color,
                                        "--reveal": `${((point.x / width) * 0.5).toFixed(2)}s`,
                                        "--wave": `${(hop * 0.17).toFixed(2)}s`
                                    }}
                                    onPointerEnter={event => { if (event.pointerType !== "touch") { setHovered(id); tintLamp(color); } }}
                                    onPointerLeave={() => { setHovered(value => value === id ? null : value); tintLamp(null); }}
                                    onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setHovered(id); }}
                                    onBlur={() => setHovered(value => value === id ? null : value)}
                                    onClick={() => { setHovered(null); select(id); }}>
                                    <span>{node.name}</span><small>{id}{risk ? ` · ${risk}` : ""}</small>
                                </button>;
                            })}
                        </div>
                    </div>
                </div>
                <div className="graph-guide">
                    <div className="graph-hint">{inspectedNode
                        ? <><strong>{inspectedNode.name}</strong><span>{providers.size} providers · {consumers.size} consumers</span></>
                        : <span>Hover to preview direct links. Click or tap to trace the full chain.</span>}
                    </div>
                    <div className="direction-key" aria-label="Edge colors">
                        <span><i className="provider-key" />Provider</span>
                        <span><i className="consumer-key" />Consumer</span>
                        <span><i className="path-key" />Risk path</span>
                        <span><i className="dashed-key" />Soft, unknown, or inferred</span>
                    </div>
                </div>
            </div>
            <div className="graph-footer">
                <div className="legend" aria-label="Domain colors">
                    {[...topology.colors].map(([domain, color]) => <span key={domain}><i style={{ background: color }} />{domain}</span>)}
                </div>
                {risks.size > 0 && <div className="risk-scale" aria-label="Risk colors, lowest to highest">
                    <small>Low</small><span className="risk-bar"><i /><i /><i /><i /></span><small>Critical</small>
                </div>}
                <div className="zoom">
                    <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => changeZoom(1 / STEP)}>−</button>
                    <button type="button" aria-label="Fit graph to view" title="Fit to view" onClick={() => setFactor(1)}>{Math.round(zoom * 100)}%</button>
                    <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => changeZoom(STEP)}>+</button>
                </div>
            </div>
        </section>
    );
}