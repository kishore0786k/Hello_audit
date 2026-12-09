const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const standaloneDir = path.join(rootDir, ".next", "standalone");
const releaseDir = path.join(rootDir, "release");
const runtimeDir = path.join(rootDir, "runtime");
const appDir = path.join(rootDir, "application");

if (!fs.existsSync(path.join(standaloneDir, "server.js"))) {
  throw new Error(
    "Missing .next/standalone/server.js. Run `npm run electron:prepare` first."
  );
}

const installerSrc = path.join(releaseDir, "Supplier Ledger Setup.exe");
const installerDest = path.join(rootDir, "Supplier Ledger Setup.exe");

fs.rmSync(runtimeDir, { recursive: true, force: true });
fs.rmSync(appDir, { recursive: true, force: true });
fs.mkdirSync(runtimeDir, { recursive: true });
fs.mkdirSync(appDir, { recursive: true });

// 1. Bundle Node.js runtime at root/runtime/node.exe
fs.copyFileSync(process.execPath, path.join(runtimeDir, "node.exe"));

// 2. Copy Next.js standalone production server + better-sqlite3 to root/application/
fs.cpSync(standaloneDir, appDir, {
  recursive: true,
  force: true,
  dereference: true,
});

// 3. Copy shared lifecycle & launcher scripts into application/
fs.copyFileSync(
  path.join(rootDir, "electron", "server-lifecycle.cjs"),
  path.join(appDir, "server-lifecycle.cjs")
);
fs.copyFileSync(
  path.join(rootDir, "scripts", "launch-browser.cjs"),
  path.join(appDir, "launch-browser.cjs")
);
fs.copyFileSync(
  path.join(rootDir, "scripts", "stop-server.cjs"),
  path.join(appDir, "stop-server.cjs")
);

// 4. Copy verified Electron NSIS installer to project root
if (!fs.existsSync(installerSrc)) {
  throw new Error(`Expected Electron installer not found at ${installerSrc}`);
}
fs.copyFileSync(installerSrc, installerDest);

// 5. Write root-level Supplier Ledger.bat
const startBat = `@echo off
setlocal
set "APP_ROOT=%~dp0"
set "NODE_EXE=%APP_ROOT%runtime\\node.exe"
set "LAUNCHER_JS=%APP_ROOT%application\\launch-browser.cjs"

if not exist "%NODE_EXE%" (
  echo [Supplier Ledger] Missing bundled Node.js runtime at:
  echo   %NODE_EXE%
  pause
  exit /b 1
)

if not exist "%LAUNCHER_JS%" (
  echo [Supplier Ledger] Missing application launcher at:
  echo   %LAUNCHER_JS%
  pause
  exit /b 1
)

echo Starting Supplier Ledger on 127.0.0.1:34125...
"%NODE_EXE%" "%LAUNCHER_JS%"
if errorlevel 1 (
  echo.
  echo Supplier Ledger could not start. See the error message above.
  pause
  exit /b 1
)
exit /b 0
`;
fs.writeFileSync(path.join(rootDir, "Supplier Ledger.bat"), startBat, "utf8");

// 6. Write root-level Stop Supplier Ledger.bat
const stopBat = `@echo off
setlocal
set "APP_ROOT=%~dp0"
set "NODE_EXE=%APP_ROOT%runtime\\node.exe"
set "STOP_JS=%APP_ROOT%application\\stop-server.cjs"

if not exist "%NODE_EXE%" (
  echo [Supplier Ledger] Missing bundled Node.js runtime.
  pause
  exit /b 1
)

"%NODE_EXE%" "%STOP_JS%"
pause
exit /b 0
`;
fs.writeFileSync(
  path.join(rootDir, "Stop Supplier Ledger.bat"),
  stopBat,
  "utf8"
);

console.log("Root-level Windows distribution assembled:");
console.log(`- ${installerDest}`);
console.log(`- ${path.join(rootDir, "Supplier Ledger.bat")}`);
console.log(`- ${path.join(rootDir, "Stop Supplier Ledger.bat")}`);
console.log(`- ${runtimeDir}`);
console.log(`- ${appDir}`);
