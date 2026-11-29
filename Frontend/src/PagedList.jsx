import { useState } from "react";

const PAGE_SIZE = 40;

export default function PagedList({ items, className, children, controlsFirst = false }) {
    const [requested, setPage] = useState(0);
    const pages = Math.ceil(items.length / PAGE_SIZE);
    const page = Math.min(requested, Math.max(0, pages - 1));
    const controls = pages > 1 && <div className="page-controls">
            <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
            <span>{page + 1} / {pages}</span>
            <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>;
    return <>
        {controlsFirst && controls}
        <ul className={className}>{items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(children)}</ul>
        {controls}
    </>;
}
