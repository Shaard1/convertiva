import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

function convert(tool, source, target, input) {
  return execFileSync("docker", [
    "run", "--rm", "-i", "--network=none", "--read-only", "--cap-drop=ALL",
    "--security-opt=no-new-privileges", "--memory=1g", "--cpus=1", "--pids-limit=128",
    "--tmpfs=/tmp:rw,nosuid,size=512m", "--pull=never", "convertiva-specialist:local",
    tool, source, target,
  ], { input, timeout: 150000, windowsHide: true });
}

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16"><rect width="32" height="16" fill="blue"/></svg>';
const png = convert("vector-converter", "svg", "png", svg);
assert.deepEqual(png.subarray(0, 8), Buffer.from("89504e470d0a1a0a", "hex"));
assert.equal(png.readUInt32BE(16), 32);
assert.equal(png.readUInt32BE(20), 16);
console.log("SVG to PNG verified");

const pdf = convert("vector-converter", "svg", "pdf", svg);
assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
assert.ok(pdf.toString("latin1").trimEnd().endsWith("%%EOF"));
console.log("SVG to PDF verified");

const drawing = [
  0, "SECTION", 2, "ENTITIES", 0, "LINE", 8, 0,
  10, 0, 20, 0, 30, 0, 11, 10, 21, 10, 31, 0,
  0, "ENDSEC", 0, "EOF", "",
].join("\n");
const rendered = convert("cad-converter", "dxf", "svg", drawing).toString();
assert.match(rendered, /<svg\b/);
assert.match(rendered, /<path\b/);
console.log("DXF to SVG verified");
