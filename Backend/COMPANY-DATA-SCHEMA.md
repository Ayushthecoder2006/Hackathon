# Before It Breaks company input schema

Submit one Excel workbook (.xlsx) or one text-based PDF for each system you want to assess. Assign a stable ID to each component and use exactly the same IDs in the other tables. Use the first row of each sheet for headers.

| Excel sheet or PDF section | Required columns | Optional columns |
|---|---|---|
| Components (required) | component_id, name | domain, type, criticality, version, owner |
| Dependencies (required, may contain only headers) | edge_id, consumer_id, provider_id, contract_type, strength, evidence | |
| Telemetry | observation_id, consumer_id, provider_id | timestamp, calls, status, latency_ms |
| Changes | change_id, component_id, change_type | description, urgency |
| Rules | rule, description | |

- Keep IDs unique within each table. Every consumer, provider and change component must exist in Components.
- A consumer calls or relies on its provider. For example, Checkout is the consumer when it calls Payment.
- Use these exact contract values: `API`, `Data`, `Event`, `Auth`.
- Use these exact strength values: `Hard`, `Soft`, `Unknown`.
- Use these exact evidence values: `Confirmed`, `Observed`, `Inferred`.
- Use one of these change types: `Unavailable`, `API incompatible`, `Schema incompatible`, `Event incompatible`, `Auth incompatible`.
- Rules rows supply reference text. The application applies its built-in propagation rules.
- Use text cells for IDs that contain leading zeros. Keep each file under 5 MB and each table at or below 60,000 records.

## Excel example

Create a sheet named Components containing the following rows:

| component_id | name |
|---|---|
| PAY | Payment |
| CHECKOUT | Checkout |

Create a sheet named Dependencies containing:

| edge_id | consumer_id | provider_id | contract_type | strength | evidence |
|---|---|---|---|---|---|
| E1 | CHECKOUT | PAY | API | Hard | Confirmed |

## PDF example

Put each section label and each record on its own line. Separate values with a vertical bar. Use a text PDF with selectable text and keep each record on a single line. Leave out tables you do not need. Avoid vertical bars within values, repeated headers and page numbers. Use Excel for large datasets.

```text
[Components]
component_id | name
PAY | Payment
CHECKOUT | Checkout

[Dependencies]
edge_id | consumer_id | provider_id | contract_type | strength | evidence
E1 | CHECKOUT | PAY | API | Hard | Confirmed
```

## API integration

Start the backend with `npm start`. For PDF imports install `pip install -r requirements-pdf.txt` in a Python environment. Set `DATASET_PYTHON` to that environment's Python executable if needed.

1. Send file bytes to `POST /datasets` with Content-Type set to the Excel MIME type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` or `application/pdf`. In the browser pass the File object directly as the fetch request body.
2. Read `basePath` from the 201 response. Load the company component options from `GET {basePath}/components`.
3. Submit JSON such as `{"component_id":"PAY","change_type":"API incompatible"}` to `POST {basePath}/simulate`. The result includes affected services, risk, dependency paths, evidence edge IDs and direct mitigation suggestions.

For a direct file download URL, fetch the bytes in the browser, then upload those bytes through the same endpoint. The source must allow your frontend origin through CORS. If it requires sign-in or blocks browser access, download the file and upload it locally.

The bundled workbook is still available at the existing unprefixed routes. Uploaded datasets are in memory and cleared on restart. This API is for a local demo using shared or synthetic data. Add company authentication and persistent storage before using it with confidential company files.
