#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const versionPath = path.join(root, "version.json");
const current = Number(JSON.parse(fs.readFileSync(versionPath, "utf8")).version);
const targetArg = process.argv[2];
const next = targetArg ? Number(targetArg) : current + 1;

if (!Number.isInteger(next) || next <= 0) {
  console.error("Geçerli bir sürüm numarası girin (ör. node scripts/bump-version.mjs 97)");
  process.exit(1);
}

const files = [
  {
    file: "version.json",
    transform: () => `{\n  "version": "${next}"\n}\n`
  },
  {
    file: "index.html",
    transform: (txt) =>
      txt
        .replace(/window\.APP_BUILD_VERSION = "\d+";/, `window.APP_BUILD_VERSION = "${next}";`)
        .replace(/(href|src)="((?:js\/[a-z0-9_-]+\.js|styles\.css|manifest\.json|quran_data\.js|hadis_data\.js|app\.js)\?v=)\d+"/g, `$1="$2${next}"`)
        .replace(/(id="app-version-label"[^>]*>)v\d+(<\/span>)/, `$1v${next}$2`)
  },
  {
    file: "sw.js",
    transform: (txt) =>
      txt
        .replace(/const CACHE_NAME = "rehberim-kuran-v\d+";/, `const CACHE_NAME = "rehberim-kuran-v${next}";`)
        .replace(/(\.\/(?:js\/[a-z0-9_-]+\.js|styles\.css|app\.js|quran_data\.js|hadis_data\.js|manifest\.json)\?v=)\d+/g, `$1${next}`)
  },
  {
    file: "app.js",
    transform: (txt) =>
      txt
        .replace(/window\.APP_BUILD_VERSION \|\| "\d+"/g, `window.APP_BUILD_VERSION || "${next}"`)
  }
];

for (const item of files) {
  const full = path.join(root, item.file);
  const before = fs.readFileSync(full, "utf8");
  const after = item.transform(before);
  fs.writeFileSync(full, after, "utf8");
  console.log(`Updated ${item.file} -> v${next}`);
}

console.log(`Version bump complete: v${current} -> v${next}`);
