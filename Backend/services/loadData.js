const XLSX = require("xlsx");
const path = require("path");
const workbook = XLSX.readFile(
    path.join(__dirname, "../Data", process.env.DATASET_WORKBOOK || "t1.xlsx")
);
const components = XLSX.utils.sheet_to_json(workbook.Sheets["Components"]);
const dependencies = XLSX.utils.sheet_to_json(workbook.Sheets["Dependencies"]);
const telemetry = XLSX.utils.sheet_to_json(workbook.Sheets["Telemetry"]);
const changes = XLSX.utils.sheet_to_json(workbook.Sheets["Changes"]);
const rules = XLSX.utils.sheet_to_json(workbook.Sheets["Rules"]);
module.exports = {
    components,
    dependencies,
    telemetry,
    changes,
    rules
};