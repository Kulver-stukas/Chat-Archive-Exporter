"""Reject known legacy modules and dangling extension entry points in a runtime ZIP."""
import json
import posixpath
import re
import sys
from pathlib import PurePosixPath
from zipfile import ZipFile

EXCLUDED = {
    "lib/vault-v2-dialogue.js", "lib/vault.js", "lib/vault-import-v1.js",
    "providers/chatgpt/legacy-v1.js", "lib/vault-onboarding.js", "lib/vault-transfer.js",
    "lib/legacy-background-inventory.js", "lib/legacy-library-scan.js", "lib/vault-maintenance.js",
}
REQUIRED = {"standalone/browser/vault-context.mjs","standalone/browser/directory-access.mjs","standalone/browser/holder.html", "standalone/browser/holder.mjs", "standalone/browser/access-host.mjs", "standalone/browser/access.mjs", "lib/vault-v3-runtime.js", "lib/vault-v3-fsa.js", "standalone/storage/writer.mjs", "standalone/browser/worker.mjs",
            "lib/writer-coordinator.js", "manifest.json"}

def inspect(archive):
    names = archive.namelist()
    files = set(names)
    problems = []
    if len(names) != len(files):
        problems.append("duplicate ZIP member")
    for path in sorted(files):
        if path in EXCLUDED:
            problems.append("legacy member " + path)
        if path.startswith("/") or ".." in PurePosixPath(path).parts or "\\" in path:
            problems.append("invalid path " + path)
    for path in sorted(REQUIRED - files):
        problems.append("missing " + path)
    if "manifest.json" not in files:
        return problems
    m = json.loads(archive.read("manifest.json"))
    if "offscreen" not in m.get("permissions",[]): problems.append("missing offscreen permission")
    roots = {m["background"]["service_worker"], m["side_panel"]["default_path"],
             m["action"]["default_popup"]}
    for script in m.get("content_scripts", []):
        roots.update(script["js"])
    edges = [("manifest.json", name) for name in sorted(roots)]
    for path in sorted(files):
        if path.endswith(".html"):
            for name in re.findall(r"""<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']""", archive.read(path).decode(), re.I):
                edges.append((path, name))
        if path.endswith((".js",".mjs")):
            code = archive.read(path).decode()
            for name in re.findall(r'''(?m)^import\s+(?:[^'"]+?from\s*)?['"]([^'"]+)['"]''',code):
                edges.append((path,name))
            for token in ['CAEVaultV2Dialogue','ChatArchiveVault.', 'indexed_v2']:
                if token in code: problems.append(path+' contains '+token)
            for call in re.findall(r"\bimportScripts\s*\((.*?)\)", code, re.S):
                for name in re.findall(r"""["']([^"']+\.js)["']""", call):
                    edges.append((path, name))
    for src, name in edges:
        target = str(PurePosixPath(src).parent / name) if not name.startswith("/") else name[1:]
        target=posixpath.normpath(target)
        if target in EXCLUDED or target not in files:
            problems.append(src + " -> " + target)
    return problems

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python tools/check_standalone.py runtime.zip")
    with ZipFile(sys.argv[1]) as archive:
        findings = inspect(archive)
    print(*findings, sep="\n")
    sys.exit(int(bool(findings)))
