var fs = require("fs");
var h = fs.readFileSync("tests/check.html", "utf8");
var start = h.indexOf("<script>");
var end = h.lastIndexOf("</script>");
if (start < 0 || end < 0) { console.log("NO SCRIPT TAG"); process.exit(2); }
var body = h.slice(start + 8, end);
fs.writeFileSync("evidence/_extract.js", body);
console.log("extracted", body.length, "chars -> evidence/_extract.js (parse it with: node --check)");
