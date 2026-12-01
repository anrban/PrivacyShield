import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputs = [
  ["PWA", resolve(root, "apps/pwa/dist")],
  ["extension", resolve(root, "apps/extension/dist")],
];
let checkedReferences = 0;

for (const [label, output] of outputs) {
  await requireDirectory(output, `${label} build`);
  const files = await listFiles(output);
  for (const file of files) {
    const extension = file.slice(file.lastIndexOf(".")).toLowerCase();
    if (extension === ".html") {
      await auditHtml(file, output);
    } else if (extension === ".css") {
      await auditCss(file, output);
    } else if (extension === ".js" || extension === ".mjs") {
      await auditJavaScript(file, output);
    }
  }
  console.log(`${label}: checked ${files.length} built files.`);
}

await auditPwaManifest();
await auditPwaBuildManifest();
await auditExtensionManifest();
console.log(`Built-URL audit passed (${checkedReferences} local references).`);

async function auditHtml(file, output) {
  const html = await readFile(file, "utf8");
  const attributes = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  for (const match of html.matchAll(attributes)) {
    await assertLocalReference(match[1], file, output);
  }
}

async function auditCss(file, output) {
  const css = await readFile(file, "utf8");
  const urls = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
  for (const match of css.matchAll(urls)) {
    if (match[2]) await assertLocalReference(match[2], file, output);
  }
  const imports = /@import\s+(?:url\()?['"]([^'"]+)['"]\)?/gi;
  for (const match of css.matchAll(imports)) {
    await assertLocalReference(match[1], file, output);
  }
}

async function auditJavaScript(file, output) {
  const source = await readFile(file, "utf8");
  const externalReferences =
    /\b(?:import\s*(?:\(\s*)?|from\s*|importScripts\s*\(|new\s+(?:Worker|SharedWorker)\s*\(|new\s+URL\s*\()\s*(['"])(?:https?:)?\/\//i;
  if (externalReferences.test(source)) {
    throw new Error(
      `External script/worker URL found in ${relative(root, file)}`,
    );
  }

  const localReferences = [
    /\bfrom\s*(['"])((?:\.{1,2}\/|\/)[^'"]+)\1/g,
    /\bimport\s*(?:\(\s*)?(['"])((?:\.{1,2}\/|\/)[^'"]+)\1/g,
    /\bnew\s+URL\s*\(\s*(['"])((?:\.{1,2}\/|\/)[^'"]+)\1/g,
    /\b(?:importScripts|new\s+(?:Worker|SharedWorker))\s*\(\s*(['"])((?:\.{1,2}\/|\/)[^'"]+)\1/g,
  ];
  for (const pattern of localReferences) {
    for (const match of source.matchAll(pattern)) {
      const reference = match[2];
      await assertLocalReference(
        reference,
        file,
        output,
        reference === "." || reference.endsWith("/"),
      );
    }
  }
}

async function auditPwaManifest() {
  const output = resolve(root, "apps/pwa/dist");
  const manifestPath = resolve(output, "manifest.webmanifest");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  for (const key of ["start_url", "scope"]) {
    if (manifest[key])
      await assertLocalReference(manifest[key], manifestPath, output);
  }
  const routeReferences = [
    manifest.share_target?.action,
    ...(manifest.shortcuts ?? []).map((shortcut) => shortcut.url),
    ...(manifest.protocol_handlers ?? []).map((handler) => handler.url),
  ];
  for (const reference of routeReferences) {
    if (reference) assertSameOriginReference(reference, manifestPath, output);
  }
  const assetReferences = [
    ...(manifest.icons ?? []).map((icon) => icon.src),
    ...(manifest.screenshots ?? []).map((screenshot) => screenshot.src),
    ...(manifest.shortcuts ?? []).flatMap((shortcut) =>
      (shortcut.icons ?? []).map((icon) => icon.src),
    ),
  ];
  for (const reference of assetReferences) {
    await assertLocalReference(reference, manifestPath, output);
  }
}

async function auditPwaBuildManifest() {
  const output = resolve(root, "apps/pwa/dist");
  const manifestPath = resolve(output, "build-manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  for (const entry of Object.values(manifest)) {
    for (const key of ["file", "css", "assets"]) {
      const values = Array.isArray(entry[key]) ? entry[key] : [entry[key]];
      for (const value of values) {
        if (typeof value === "string") {
          await assertLocalReference(value, manifestPath, output);
        }
      }
    }
  }
}

async function auditExtensionManifest() {
  const output = resolve(root, "apps/extension/dist");
  const manifestPath = resolve(output, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const localPaths = [
    manifest.background?.service_worker,
    manifest.action?.default_popup,
    manifest.options_page,
    manifest.options_ui?.page,
    manifest.devtools_page,
    manifest.side_panel?.default_path,
    ...Object.values(manifest.icons ?? {}),
    ...Object.values(manifest.chrome_url_overrides ?? {}),
    ...(manifest.content_scripts ?? []).flatMap((script) => [
      ...(script.js ?? []),
      ...(script.css ?? []),
    ]),
    ...(manifest.web_accessible_resources ?? []).flatMap(
      (resource) => resource.resources ?? [],
    ),
  ];
  for (const value of localPaths) {
    if (value) await assertLocalReference(value, manifestPath, output);
  }
}

async function assertLocalReference(
  reference,
  sourceFile,
  output,
  allowDirectory = false,
) {
  const url = assertSameOriginReference(reference, sourceFile, output);
  if (!url || !url.pathname || url.pathname === "/") return;
  const decodedPath = decodeURIComponent(url.pathname);
  const target = resolve(output, `.${decodedPath}`);
  if (target !== output && !target.startsWith(`${output}${sep}`)) {
    throw new Error(`Asset URL escapes build output: "${reference}"`);
  }
  if (allowDirectory) {
    try {
      await stat(target);
    } catch {
      throw new Error(
        `Missing built asset "${reference}" (${relative(root, target)}).`,
      );
    }
  } else {
    await requireFile(target, reference);
  }
  checkedReferences += 1;
}

function assertSameOriginReference(reference, sourceFile, output) {
  if (/^(?:data:|blob:|#)/i.test(reference)) return undefined;
  const sourceUrl = new URL(
    relative(output, sourceFile),
    "https://privacyshield.invalid/",
  );
  let url;
  try {
    url = new URL(reference, sourceUrl);
  } catch {
    throw new Error(
      `Invalid asset URL "${reference}" in ${relative(root, sourceFile)}`,
    );
  }
  if (url.origin !== "https://privacyshield.invalid") {
    throw new Error(
      `Non-local asset URL "${reference}" in ${relative(root, sourceFile)}`,
    );
  }
  return url;
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = resolve(directory, entry.name);
      return entry.isDirectory() ? listFiles(path) : [path];
    }),
  );
  return nested.flat();
}

async function requireDirectory(path, label) {
  try {
    if (!(await stat(path)).isDirectory()) throw new Error();
  } catch {
    throw new Error(`${label} is missing; run npm run build first.`);
  }
}

async function requireFile(path, reference) {
  try {
    if (!(await stat(path)).isFile()) throw new Error();
  } catch {
    throw new Error(
      `Missing built asset "${reference}" (${relative(root, path)}).`,
    );
  }
}
