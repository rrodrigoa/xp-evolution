"""Download exactly the reviewed wheel and sdist and verify both against local artifacts."""

import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener

_NAME = "xp-evolutions"


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def artifact_urls(metadata: object, built: dict[str, str]) -> dict[str, str]:
    if not isinstance(metadata, dict) or not isinstance(metadata.get("urls"), list):
        raise ValueError("Invalid TestPyPI release metadata")
    found: dict[str, str] = {}
    for entry in metadata["urls"]:
        if not isinstance(entry, dict) or not isinstance(entry.get("filename"), str):
            raise ValueError("Unexpected TestPyPI release file")
        filename = entry["filename"]
        url = entry.get("url")
        digests = entry.get("digests")
        if (
            filename not in built
            or filename in found
            or not isinstance(url, str)
            or not isinstance(digests, dict)
        ):
            raise ValueError("Invalid TestPyPI artifact URL")
        parsed = urlsplit(url)
        if (
            parsed.scheme != "https"
            or parsed.netloc != "test-files.pythonhosted.org"
            or parsed.query
            or parsed.fragment
            or not parsed.path.startswith("/packages/")
            or parsed.path.rsplit("/", 1)[-1] != filename
            or digests.get("sha256") != built[filename]
        ):
            raise ValueError("TestPyPI file identity differs from the reviewed build")
        found[filename] = url
    if found.keys() != built.keys():
        raise ValueError("TestPyPI is missing the reviewed wheel or sdist")
    return found


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version")
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    parser.add_argument("--out", type=Path, default=Path("fetched"))
    args = parser.parse_args()
    if re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:a[0-9]+|b[0-9]+|rc[0-9]+)?", args.version) is None:
        parser.error("Expected a release version")
    files = {
        f"xp_evolutions-{args.version}-py3-none-any.whl": "",
        f"xp_evolutions-{args.version}.tar.gz": "",
    }
    sizes = {}
    for filename in files:
        artifact = args.dist / filename
        with artifact.open("rb") as stream:
            files[filename] = hashlib.file_digest(stream, "sha256").hexdigest()
        sizes[filename] = artifact.stat().st_size
    opener = build_opener(ProxyHandler({}), _NoRedirect())
    endpoint = f"https://test.pypi.org/pypi/{_NAME}/{args.version}/json"
    with opener.open(endpoint, timeout=15) as response:
        raw = response.read(262_145)
    if len(raw) > 262_144:
        raise ValueError("TestPyPI metadata exceeds size limit")
    urls = artifact_urls(json.loads(raw), files)
    args.out.mkdir(parents=True, exist_ok=False)
    for filename, url in urls.items():
        with opener.open(url, timeout=30) as response:
            content = response.read(sizes[filename] + 1)
        if (
            len(content) != sizes[filename]
            or hashlib.sha256(content).hexdigest() != files[filename]
        ):
            raise ValueError("Downloaded TestPyPI artifact differs from the reviewed build")
        with (args.out / filename).open("xb") as target:
            target.write(content)
        print(f"VERIFIED {filename} sha256:{files[filename]}")


if __name__ == "__main__":
    main()
