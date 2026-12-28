const fs = require("node:fs");
const out = fs.readFileSync("dist/bundle.txt", "utf8");
if (!out.includes("core ")) throw new Error("cli bundle did not include core output");
console.log("cli test ok");
