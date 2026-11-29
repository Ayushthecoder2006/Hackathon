const XLSX = require("xlsx");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { schema, values } = require("./datasetSchema");
const { validateData } = require("./validateData");

const MAX_TABLE_RECORDS = 60_000;

class ImportError extends Error {}

function parseWorkbook(buffer) {
    if (buffer.subarray(0, 4).toString("hex") !== "504b0304") {
        throw new ImportError("Expected an .xlsx workbook");
    }

    try {
        const workbook = XLSX.read(buffer, { type: "buffer", sheetRows: MAX_TABLE_RECORDS + 2, dense: true });
        return Object.fromEntries(Object.keys(schema)
            .filter(name => workbook.Sheets[name])
            .map(name => [name, XLSX.utils.sheet_to_json(workbook.Sheets[name], {
                header: 1,
                blankrows: false,
                defval: ""
            })]));
    } catch {
        throw new ImportError("Could not read this Excel workbook");
    }
}

function extractPdf(buffer) {
    if (!buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
        throw new ImportError("Expected a PDF document");
    }

    return new Promise((resolve, reject) => {
        const child = spawn(process.env.DATASET_PYTHON || "python3",
            [path.join(__dirname, "extractPdf.py")],
            { stdio: ["pipe", "pipe", "ignore"], timeout: 10000 });
        const chunks = [];
        let size = 0;
        child.on("error", error => {
            reject(error.code === "ENOENT"
                ? new ImportError("PDF import requires Python and pypdf on the server")
                : error);
        });
        child.stdin.on("error", () => {});
        child.stdout.on("data", chunk => {
            size += chunk.length;
            if (size > 2 * 1024 * 1024) {
                child.kill();
                reject(new ImportError("PDF contains too much text"));
                return;
            }
            chunks.push(chunk);
        });
        child.on("close", code => {
            if (code !== 0) {
                reject(new ImportError("Could not extract PDF text. Use the template and check the server has pypdf."));
                return;
            }
            resolve(Buffer.concat(chunks).toString("utf8"));
        });
        child.stdin.end(buffer);
    });
}

async function parsePdf(buffer) {
    const sheets = {};
    let section;
    for (const raw of (await extractPdf(buffer)).split(/\r?\n/)) {
        const line = raw.trim();
        const heading = /^\[([A-Za-z]+)\]$/.exec(line)?.[1];
        if (heading && Object.hasOwn(schema, heading)) {
            section = heading;
            if (sheets[section]) throw new ImportError(`Repeated PDF section [${section}]`);
            sheets[section] = [];
        } else if (section && line) {
            sheets[section].push(line.split("|").map(cell => cell.trim()));
        }
    }
    return sheets;
}

function normalizeSheets(sheets) {
    const data = {};
    for (const [name, definition] of Object.entries(schema)) {
        const rows = sheets[name];
        const key = name.toLowerCase();

        if (!rows && !definition.requiredSheet) {
            data[key] = [];
            continue;
        }

        const header = rows?.[0]?.map(cell => String(cell).trim()) ?? [];
        const knownHeaders = [...definition.required, ...definition.optional];
        const missing = definition.required.filter(field => !header.includes(field));
        if (missing.length || new Set(header).size !== header.length) {
            throw new ImportError(`${name}: expected unique headers including ${definition.required.join(", ")}`);
        }
        if (rows.length - 1 > MAX_TABLE_RECORDS) {
            throw new ImportError(`${name}: maximum ${MAX_TABLE_RECORDS.toLocaleString("en-US")} records`);
        }

        data[key] = rows.slice(1).map((row, index) => {
            if (row.slice(header.length).some(cell => String(cell ?? "").trim())) {
                throw new ImportError(`${name} row ${index + 2}: too many columns`);
            }
            const record = {};
            for (const field of knownHeaders) {
                const raw = row[header.indexOf(field)];
                const value = String(raw ?? "").trim();
                if (!value && definition.required.includes(field)) {
                    throw new ImportError(`${name} row ${index + 2}: missing ${field}`);
                }
                if (values[field] && !values[field].includes(value)) {
                    throw new ImportError(`${name} row ${index + 2}: invalid ${field} "${value}"`);
                }
                if (!value) continue;
                if (field === "calls" || field === "latency_ms") {
                    const number = Number(value);
                    if (!Number.isFinite(number) || number < 0) {
                        throw new ImportError(`${name} row ${index + 2}: invalid ${field}`);
                    }
                    record[field] = number;
                } else {
                    record[field] = value;
                }
            }
            return record;
        });
    }

    if (!data.components.length) throw new ImportError("Components: provide at least one component");
    const validation = validateData(data);
    if (!validation.valid) {
        throw new ImportError(validation.errors.slice(0, 20).join("; "));
    }
    return { data, counts: validation.counts };
}

async function importDataset(buffer, mediaType) {
    return normalizeSheets(mediaType === "application/pdf"
        ? await parsePdf(buffer)
        : parseWorkbook(buffer));
}

module.exports = { ImportError, importDataset };
