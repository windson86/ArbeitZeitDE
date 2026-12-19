
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const publish = path.join(__dirname, "dist");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const sources = new Set(["index.html", ...Array.from(
    html.matchAll(/(?:src|href)="((?:css|js)\/[a-z0-9._-]+|languages\.js)"/gi), match => match[1]
)]);
if (!sources.has("js/auth.js") || !sources.has("js/demo-worktime.js")) {
    throw new Error("Missing Werkregie entry points");
}
for (const name of ["demo/index.html", "demo/demo.css", "demo/demo.js", "demo/project-editing.html", "demo/project-editing.js",
    "demo/bautagebuch-concept.html", "demo/bautagebuch-concept.css", "demo/bautagebuch-concept.js",
    "demo/project-details.png", "demo/project-team.png", "demo/project-reports.png", "demo/uvod.webm", "demo/uvod.mp4"]) {
    if (!(name.endsWith(".webm") || name.endsWith(".mp4")) || fs.existsSync(path.join(__dirname, name))) {
        sources.add(name);
    }
}
for (const name of ["manifest.webmanifest", ...fs.readdirSync(path.join(__dirname, "icons")).map(file => "icons/" + file)]) {
    if (fs.existsSync(path.join(__dirname, name))) sources.add(name);
}
const version = "1.ea." + execFileSync("git", ["rev-list", "--count", "HEAD"], { encoding: "utf8" }).trim();
fs.mkdirSync(publish, { recursive: true });
for (const name of sources) {
    const target = path.join(publish, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const asset = fs.readFileSync(path.join(__dirname, name));
    fs.writeFileSync(target, name === "js/auth.js" ? asset.toString("utf8").replace("1.ea.x", version) : asset);
}
console.log("Werkregie " + version + ": " + sources.size + " public assets");
