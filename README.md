# Before It Breaks

Before It Breaks helps engineers answer a question before deploying a change: **If this component breaks, what else could fail, and why?**

Choose a component, simulate an outage or a breaking change, and trace the impact through an interactive dependency graph. Each result shows the affected component, its risk level, and the dependency path behind that prediction.

[Open the dashboard](https://hackathon-vi99.vercel.app) · [Browse the full-stack source](https://github.com/Ayushthecoder2006/Hackathon/tree/backend-api)

## See it in action

In the sample dataset, `billing-worker` relies on `billing-queue` to receive events. What happens if the queue goes offline?

| Proposed change | Affected component | Predicted impact | Why |
| --- | --- | --- | --- |
| `billing-queue` (`S036`) becomes unavailable | `billing-worker` (`S033`) | Direct · Degraded | Dependency `L060` records a confirmed, soft event dependency |

To reproduce this example, load `PS04_Before_It_Breaks.xlsx`, select **S036**, choose **Unavailable**, and click **Run simulation**.

## How it works

1. **Load a system.** Use a bundled dataset or upload an Excel workbook or structured PDF describing your components and dependencies.
2. **Choose a change.** Simulate an outage, an incompatible API, a schema change, an event change, or an authentication change.
3. **Trace the impact.** The engine follows dependencies from the changed provider to the consumers that rely on it. For a breaking change, it first checks which consumers use the affected contract.
4. **Inspect the evidence.** Explore direct and indirect impacts, risk levels, dependency paths, and recommended checks before rollout.

## Run locally

Use Node.js 22.12 or later and npm. The `backend-api` branch contains both the frontend and backend.

**Terminal 1 — Start the API with the sample dataset**

```bash
git clone --branch backend-api https://github.com/Ayushthecoder2006/Hackathon.git
cd Hackathon/Backend
npm ci
DATASET_WORKBOOK=PS04_Before_It_Breaks.xlsx npm start
```

The API runs at `http://localhost:4000`.

**Terminal 2 — Start the dashboard**

Open a second terminal in the folder where you ran `git clone`, then run:

```bash
cd Hackathon/Frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. To use a separately hosted backend, set `VITE_API_URL` in `Frontend/.env.local`.

## Try the API

With the sample dataset running, this request reproduces the billing example above:

```bash
curl http://localhost:4000/changes/CH001/simulation
```

| Endpoint | What it does |
| --- | --- |
| `GET /components` | Lists components and supports filtering by domain, type, or criticality |
| `GET /components/:id/consumers` | Shows which components directly rely on a provider |
| `POST /simulate` | Simulates a change using `component_id` and `change_type` |
| `GET /validate` | Checks the dataset for validation issues |
| `GET /datasets/schema` | Returns the upload schema and accepted values |
| `POST /datasets` | Imports an XLSX or structured PDF and returns a dataset ID |

## Bring your own dataset

Include a **Components** table and a **Dependencies** table. You can also supply **Telemetry**, **Changes**, and **Rules**. Uploads are limited to 5 MB and stay in memory until the API process restarts.

Excel imports work with the Node.js backend. PDF imports also require Python and the packages in `Backend/requirements-pdf.txt`.

[View the dataset schema and examples](https://github.com/Ayushthecoder2006/Hackathon/blob/backend-api/Backend/COMPANY-DATA-SCHEMA.md)

## Built with

| Layer | Technology |
| --- | --- |
| Interactive dashboard | React, Vite, Axios |
| Backend API | Node.js, Express |
| Impact analysis | Directed dependency graph and rule-based risk propagation |
| Data import | SheetJS for Excel, Python and pypdf for structured PDFs |
