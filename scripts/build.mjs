import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const config = process.argv.includes("--prod") ? "tsconfig.prod.json" : "tsconfig.json";
const tsc = (...args) => execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "-p", config, ...args], { stdio: "inherit" });
tsc();
tsc("--module", "commonjs", "--moduleResolution", "node", "--verbatimModuleSyntax", "false", "--outDir", "dist/cjs");
writeFileSync("dist/cjs/package.json", '{"type":"commonjs"}\n');
