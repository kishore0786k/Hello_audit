const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const standaloneDir = path.join(rootDir, ".next", "standalone");
const staticSrc = path.join(rootDir, ".next", "static");
const staticDest = path.join(standaloneDir, ".next", "static");
const publicSrc = path.join(rootDir, "public");
const publicDest = path.join(standaloneDir, "public");

if (!fs.existsSync(path.join(standaloneDir, "server.js"))) {
  throw new Error(
    "Missing .next/standalone/server.js. Run `npm run build` first."
  );
}

fs.mkdirSync(path.dirname(staticDest), { recursive: true });
fs.cpSync(staticSrc, staticDest, { recursive: true, force: true });

if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDest, { recursive: true, force: true });
}

// Never bundle local development database files inside the standalone server
const bundledDataDir = path.join(standaloneDir, "data");
if (fs.existsSync(bundledDataDir)) {
  fs.rmSync(bundledDataDir, { recursive: true, force: true });
}

// Materialize symlinks/junctions (e.g. Turbopack .next/node_modules/better-sqlite3-*)
// so electron-builder / 7za never fails on Windows directory junctions.
function materializeSymlinks(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const lstat = fs.lstatSync(fullPath);
    if (lstat.isSymbolicLink()) {
      const target = fs.realpathSync(fullPath);
      fs.rmSync(fullPath, { recursive: true, force: true });
      fs.cpSync(target, fullPath, { recursive: true, force: true, dereference: true });
    } else if (lstat.isDirectory()) {
      materializeSymlinks(fullPath);
    }
  }
}

materializeSymlinks(standaloneDir);

console.log("Prepared .next/standalone bundle cleanly.");
