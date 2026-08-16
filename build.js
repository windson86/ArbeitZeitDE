const fs = require("fs");
const { execSync } = require("child_process");

const commitCount = execSync("git rev-list --count HEAD")
    .toString()
    .trim();

const version = `1.ea.${commitCount}`;

const file = "js/auth.js";
const source = fs.readFileSync(file, "utf8");

fs.writeFileSync(
    file,
    source.replace("1.ea.x", version)
);

console.log(`ArbeitsZeit EA version: ${version}`);