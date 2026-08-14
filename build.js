const fs = require("fs");
const { execSync } = require("child_process");

const commitCount = execSync("git rev-list --count HEAD")
    .toString()
    .trim();

const version = `1.0.${commitCount}`;

const source = fs.readFileSync("index.html", "utf8");

const html = source.replaceAll("1.0.x", version);

fs.mkdirSync("dist", { recursive: true });

fs.writeFileSync("dist/index.html", html);
fs.copyFileSync("languages.js", "dist/languages.js");

console.log(`ArbeitsZeit version: ${version}`);