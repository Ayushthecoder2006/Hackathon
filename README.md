# Before It Breaks

**Find out what could break before you deploy a change.**

When a service changes its API, goes offline, or publishes an incompatible event, which teams need to know? Before It Breaks traces the dependencies, identifies the affected components, and shows the evidence behind each risk label.

[Open the dashboard](https://hackathon-vi99.vercel.app) · [Browse the full-stack source](https://github.com/Ayushthecoder2006/Hackathon/tree/backend-api) · [Jump to setup](#run-locally)

## One outage, traced

The sample workbook includes a billing queue and a worker that consumes its events. Select **`S036 · billing-queue`**, choose **Unavailable**, and click **Run simulation**.

| Proposed change | Affected component | Simulation result |
| --- | --- | --- |
| `billing-queue` goes offline | `billing-worker` (`S033`) | **Direct impact · Degraded** |

**Why Degraded?** Dependency `L060` records that the worker relies on the queue through an **Event** contract. The dependency is **Soft** and the evidence is **Confirmed**. That combination produces the **Degraded** label. The result includes `L060`, so an engineer can inspect the dependency behind the prediction.

## How a change travels

The simulator starts at the component being changed. An outage can affect consumers across every contract type. A compatibility change starts with consumers that use the affected contract.

```mermaid
flowchart TD
    A["Proposed change to a provider"] --> B{"What changed?"}
    B -->|Outage| C["Include all direct consumers"]
    B -->|Breaking change| D["Match the affected contract"]
    D --> E["API, Data, Event, or Auth"]
    C --> F["Trace downstream dependencies"]
    E --> F
    F --> G["Report affected components, paths, and evidence"]
```

For example, choose **Event incompatible** to investigate a change to a message format. Choose **Unavailable** to explore what happens when the provider goes offline entirely.

## How to read a risk label

The engine uses dependency strength and supporting evidence to classify each edge it traverses.

| Dependency strength | Confirmed or observed evidence | Inferred evidence |
| --- | --- | --- |
| Hard | 🔴 **High** | ⚪ **Uncertain** |
| Soft | 🟠 **Degraded** | ⚪ **Uncertain** |
| Unknown | ⚪ **Uncertain** | ⚪ **Uncertain** |

**Direct** and **indirect** describe where a component sits along the path. **High**, **Degraded**, and **Uncertain** describe the predicted risk. In the billing example, the worker is one hop away, so its impact is both **direct** and **degraded**.

## Inside the application

```mermaid
flowchart TD
    UI["React dashboard"] -->|Requests| API["Express API"]
    Demo["Bundled workbook"] --> Data["Validated dataset"]
    Upload["Uploaded XLSX or structured PDF"] --> Import["Parse and validate"]
    Import --> Data
    Data --> Graph["Dependency graph"]
    API -->|Selected component and change| Engine["Risk engine"]
    Graph --> Engine
    Engine --> Report["Impact paths and evidence"]
    Report --> UI
```

| Layer | Implementation |
| --- | --- |
| Dashboard | React, Vite, Axios |
| API | Node.js, Express |
| Simulation | Directed dependency graph and rule-based risk propagation |
| Imports | SheetJS for Excel; Python and pypdf for structured PDFs |

## Run locally

Use **Node.js 22.12+** and **npm**. The `backend-api` branch contains both the dashboard and the API.

### 1. Start the API

```bash
git clone --branch backend-api https://github.com/Ayushthecoder2006/Hackathon.git
cd Hackathon/Backend
npm ci
DATASET_WORKBOOK=PS04_Before_It_Breaks.xlsx npm start
```

The API runs at `http://localhost:4000`. This command loads the workbook used in the billing example.

### 2. Start the dashboard

Open a second terminal in the directory where you ran `git clone`.

```bash
cd Hackathon/Frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. To connect the dashboard to a separately hosted API, set `VITE_API_URL` in `Frontend/.env.local` before starting Vite.

### 3. Reproduce the billing result

In the dashboard, select **S036 → Unavailable → Run simulation**. To retrieve the same saved scenario directly from the API:

```bash
curl http://localhost:4000/changes/CH001/simulation
```

Look for `S033` in `affected`, `Degraded` in `risk`, and `L060` in `evidence`.

## Bring your own system

Choose **Upload dataset** and supply an Excel workbook or a structured, text-based PDF. Keep component IDs consistent across tables so the simulator can connect each consumer to its provider.

| Table | What it contributes |
| --- | --- |
| **Components** · required | The services, workers, queues, and other components in your system |
| **Dependencies** · required | Who depends on whom, through which contract, and how strong the evidence is |
| **Telemetry** · optional | Observations that can support dependency evidence |
| **Changes** · optional | Saved scenarios that can be simulated by ID |
| **Rules** · optional | Reference descriptions accompanying the dataset |

Uploads can be up to **5 MB**. Uploaded datasets are held in memory and expire when the API process restarts. For PDF support, install `Backend/requirements-pdf.txt` in the Python environment used by the backend.

[Read the dataset schema and see example inputs](https://github.com/Ayushthecoder2006/Hackathon/blob/backend-api/Backend/COMPANY-DATA-SCHEMA.md)

## API reference

| Request | Use it to |
| --- | --- |
| `GET /components` | Browse components or filter by domain, type, or criticality |
| `GET /components/:id/consumers` | Find the direct consumers of a provider |
| `POST /simulate` | Simulate a `component_id` and `change_type` |
| `GET /changes/:id/simulation` | Run a saved change scenario |
| `GET /validate` | Inspect dataset validation results |
| `GET /datasets/schema` | Read the import schema and accepted values |
| `POST /datasets` | Upload raw XLSX or PDF bytes and receive a dataset ID |

For an uploaded system, use the base path returned by the API, such as `POST /datasets/:datasetId/simulate`.
