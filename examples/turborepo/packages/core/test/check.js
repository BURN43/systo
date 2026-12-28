const fs = require("node:fs");
const out = fs.readFileSync("dist/index.txt", "utf8");
if (!out.startsWith("core ")) throw new Error("core build output missing");
console.log("core test ok");
