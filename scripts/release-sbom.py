# Copyright (c) 2026 AKzar1el and Web Validator contributors
# SPDX-License-Identifier: MIT
"""Inventory the exact release archive and its locked npm installation graph."""

import argparse
import hashlib
import json
import pathlib
import re
import tarfile
import urllib.parse
import uuid
import zipfile
from datetime import datetime, timezone


PACKAGE_PATH = re.compile(
    r"node_modules/(?:@[^/]+/)?[^/]+(?:/node_modules/(?:@[^/]+/)?[^/]+)*"
)


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def package_name(path, entry):
    return entry.get("name") or path.rsplit("node_modules/", 1)[1]


def resolve(owner, name, inventory):
    parent = owner
    while True:
        candidate = (parent + "/" if parent else "") + "node_modules/" + name
        if candidate in inventory:
            return candidate
        if not parent:
            return None
        parent = parent.rsplit("/node_modules/", 1)[0] if "/node_modules/" in parent else ""


def graph(inventory, root):
    nodes = {"": root, **inventory}
    edges = {}
    for path, entry in nodes.items():
        requested = set(entry.get("dependencies", {}))
        requested.update(entry.get("optionalDependencies", {}))
        requested.update(entry.get("peerDependencies", {}))
        edges[path] = sorted({found for name in requested if (found := resolve(path, name, inventory))})
    return edges


def reachable(edges):
    found = {""}
    queue = [""]
    while queue:
        for item in edges[queue.pop()]:
            if item not in found:
                found.add(item)
                queue.append(item)
    return found - {""}


def sbom(version, commit, artifact, inventory, root, scope, integrity):
    edges = graph(inventory, root)
    root_ref = "release:" + artifact.name
    ref = lambda path: "npm-path:" + path if path else root_ref
    components = []
    for path, entry in sorted(inventory.items()):
        full_name = package_name(path, entry)
        group, name = full_name.split("/", 1) if full_name.startswith("@") else ("", full_name)
        purl = "pkg:npm/" + (
            urllib.parse.quote(group, safe="") + "/" if group else ""
        ) + urllib.parse.quote(name, safe="") + "@" + urllib.parse.quote(entry["version"], safe="")
        properties = [{"name": "web-validator:node-modules-path", "value": path}]
        locked = integrity.get(path, {})
        if locked.get("integrity"):
            properties.append({"name": "web-validator:npm-tarball-integrity", "value": locked["integrity"]})
        if isinstance(entry.get("license"), str):
            properties.append({"name": "web-validator:declared-license", "value": entry["license"]})
        component = {
            "type": "library", "bom-ref": ref(path), "name": name,
            "version": entry["version"], "purl": purl, "properties": properties,
        }
        if group:
            component["group"] = group
        components.append(component)
    return {
        "$schema": "https://cyclonedx.org/schema/bom-1.6.schema.json",
        "bomFormat": "CycloneDX", "specVersion": "1.6", "version": 1,
        "serialNumber": "urn:uuid:" + str(uuid.uuid4()),
        "metadata": {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "component": {
                "type": "application", "name": root["name"], "version": version,
                "bom-ref": root_ref,
                "hashes": [{"alg": "SHA-256", "content": sha256(artifact)}],
                "properties": [
                    {"name": "web-validator:source-commit", "value": commit},
                    {"name": "web-validator:inventory-scope", "value": scope},
                ],
            },
        },
        "components": components,
        "dependencies": [{"ref": ref(path), "dependsOn": [ref(item) for item in children]}
                         for path, children in sorted(edges.items())],
    }


def create(release, version, commit, output):
    if not re.fullmatch(r"\d+\.\d+\.\d+", version) or not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise ValueError("Expected stable release version and exact source commit")
    prefix = f"mcp-web-validator-{version}"
    npm, mcpb, source = (release / (prefix + suffix)
                         for suffix in (".tgz", ".mcpb", "-source.tar.gz"))
    # The caller must first independently verify the existing signed release manifest.
    # Check the exact artifact hashes again; never accept missing or duplicate entries.
    entries = {}
    for line in (release / "SHA256SUMS").read_text(encoding="ascii").splitlines():
        match = re.fullmatch(r"([a-f0-9]{64})  ([A-Za-z0-9_.-]+)", line)
        if not match or match[2] in entries:
            raise ValueError("Invalid manifest")
        entries[match[2]] = match[1]
    for artifact in (npm, mcpb, source):
        if entries.get(artifact.name) != sha256(artifact):
            raise ValueError("Artifact hash mismatch: " + artifact.name)
    with tarfile.open(source, "r:gz") as archive:
        lock_bytes = archive.extractfile(prefix + "/package-lock.json").read()
    with tarfile.open(npm, "r:gz") as archive:
        package_bytes = archive.extractfile("package/package.json").read()
        if any(item.name.startswith("package/node_modules/") for item in archive):
            raise ValueError("Unexpected bundled npm packages; extend inventory method")
    root = json.loads(package_bytes)
    lock = json.loads(lock_bytes)["packages"]
    if root["name"] != "mcp-web-validator" or root["version"] != version or lock[""]["version"] != version:
        raise ValueError("Release identity mismatch")
    candidates = {path: entry for path, entry in lock.items() if path}
    locked_paths = reachable(graph(candidates, root))
    locked = {path: candidates[path] for path in locked_paths}
    actual = {}
    with zipfile.ZipFile(mcpb) as archive:
        if archive.read("package.json") != package_bytes or archive.read("package-lock.json") != lock_bytes:
            raise ValueError("MCPB does not match npm payload and source lock")
        for member in archive.namelist():
            if not member.endswith("/package.json"):
                continue
            path = member.removesuffix("/package.json")
            if not PACKAGE_PATH.fullmatch(path):
                continue
            if path in actual:
                raise ValueError("Duplicate package manifest")
            entry = json.loads(archive.read(member))
            expected = candidates.get(path)
            if not expected or entry["name"] != package_name(path, expected) or entry["version"] != expected["version"]:
                raise ValueError("Unmatched actual package: " + path)
            actual[path] = entry
    for label, artifact, inventory, scope in (
        ("npm", npm, locked, "Tagged npm lock's reachable production/optional/peer dependency candidates; installation resolution may differ. No node_modules shipped in npm tarball."),
        ("mcpb", mcpb, actual, "All physically bundled npm package manifests in the exact MCPB archive, including extra optional/build packages if shipped."),
    ):
        data = sbom(version, commit, artifact, inventory, root, scope, candidates)
        with (output / f"{prefix}-{label}.cdx.json").open("x", encoding="utf-8", newline="\n") as stream:
            json.dump(data, stream, indent=2)
            stream.write("\n")
        print(f"{label}: {len(inventory)} components; exact artifact hash {sha256(artifact)}")


def self_test():
    inventory = {
        "node_modules/a": {"version": "1", "dependencies": {"b": "*"}},
        "node_modules/a/node_modules/b": {"version": "1"},
        "node_modules/b": {"version": "2"},
        "node_modules/unused": {"version": "1"},
    }
    root = {"dependencies": {"a": "*"}}
    assert resolve("node_modules/a", "b", inventory) == "node_modules/a/node_modules/b"
    assert resolve("node_modules/a/node_modules/b", "a", inventory) == "node_modules/a"
    assert resolve("node_modules/a", "missing", inventory) is None
    assert reachable(graph(inventory, root)) == {"node_modules/a", "node_modules/a/node_modules/b"}
    assert PACKAGE_PATH.fullmatch("node_modules/@scope/name/node_modules/other")
    assert not PACKAGE_PATH.fullmatch("node_modules/a/examples/fixture")
    print("SBOM inventory self-test passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--release-dir", type=pathlib.Path)
    parser.add_argument("--version")
    parser.add_argument("--source-commit")
    parser.add_argument("--output-dir", type=pathlib.Path)
    args = parser.parse_args()
    if args.self_test:
        self_test()
    else:
        if not all((args.release_dir, args.version, args.source_commit, args.output_dir)):
            parser.error("release directory, version, source commit, output directory required")
        create(args.release_dir, args.version, args.source_commit, args.output_dir)
