const fs = require("node:fs");
const out = fs.readFileSync("dist/bundle.txt", "utf8");
if (!out.includes("core ")) throw new Error("app bundle did not include core output");
console.log("app test ok");
