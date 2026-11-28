from __future__ import annotations

import re
import tomllib
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
LINK = re.compile(r"\[[^\]]+\]\(([^)]+)\)")
WINDOWS_ABSOLUTE_PATH = re.compile(r"(?<![A-Za-z0-9])[A-Za-z]:[\\/]")
FORBIDDEN = (
    "frey",
    "cozy-room",
    "petalwake",
    "fish-home",
    "dsh-",
    "godot",
    "blender",
    "cabin world",
)


def markdown_files() -> list[Path]:
    return [
        ROOT / "README.md",
        ROOT / "THIRD-PARTY-NOTICES.md",
        *sorted((ROOT / "docs").rglob("*.md")),
        *sorted((ROOT / "art-source").rglob("*.md")),
        *sorted((ROOT / "static").rglob("*.md")),
    ]


def test_markdown_links_and_references_are_current():
    failures: list[str] = []
    for document in markdown_files():
        text = document.read_text(encoding="utf-8")
        lowered = text.lower()
        if "当前开发进度：" not in text:
            failures.append(
                f"{document.relative_to(ROOT)} is missing the current progress note"
            )
        if WINDOWS_ABSOLUTE_PATH.search(text):
            failures.append(
                f"{document.relative_to(ROOT)} contains a machine-specific Windows path"
            )
        for token in FORBIDDEN:
            if token in lowered:
                failures.append(f"{document.relative_to(ROOT)} mentions {token}")
        for raw_target in LINK.findall(text):
            target = raw_target.strip().strip("<>").split("#", 1)[0].split("?", 1)[0]
            if not target or target.startswith(("http://", "https://", "mailto:")):
                continue
            path_text = unquote(target).replace("/", "\\")
            candidate = (document.parent / path_text).resolve()
            try:
                candidate.relative_to(ROOT)
            except ValueError:
                failures.append(
                    f"{document.relative_to(ROOT)} links outside repository: {target}"
                )
                continue
            if not candidate.exists():
                failures.append(
                    f"{document.relative_to(ROOT)} has missing link: {target}"
                )
    assert failures == []


def test_docs_only_describe_v2_entry():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    manifest = (ROOT / "plugin.toml").read_text(encoding="utf-8")
    assert 'entry = "static/house-v2/index.html"' in manifest
    assert "static/index.html" not in readme
    assert "static/v2/" not in readme


def test_furniture_five_view_sources_are_categorized():
    root = ROOT / "art-source" / "furniture" / "five-view"
    files = sorted(root.glob("*.png"))
    assert len(files) == 15
    assert all(path.stem.replace("-", "").isalpha() for path in files)
    assert (root / "README.md").is_file()


def test_project_and_third_party_licenses_are_complete():
    license_text = (ROOT / "LICENSE").read_text(encoding="utf-8")
    notice = (ROOT / "NOTICE").read_text(encoding="utf-8")
    rights = (ROOT / "docs" / "ASSET-RIGHTS.md").read_text(encoding="utf-8")
    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    manifest = tomllib.loads((ROOT / "plugin.toml").read_text(encoding="utf-8"))

    assert "Apache License" in license_text
    assert "Copyright 2026 miaoluoxue" in license_text
    assert "Copyright 2026 miaoluoxue" in notice
    assert "https://github.com/Project-N-E-K-O/N.E.K.O" in notice
    assert "著作权归 **miaoluoxue** 所有" in rights
    assert "Yui 宿主角色模型" in rights
    assert "https://github.com/Project-N-E-K-O/N.E.K.O" in rights
    assert project["project"]["license"] == "Apache-2.0"
    assert project["project"]["authors"] == [{"name": "miaoluoxue"}]
    assert manifest["plugin"]["author"]["name"] == "miaoluoxue"
    assert (ROOT / "THIRD-PARTY-NOTICES.md").is_file()
    assert (ROOT / "static" / "vendor" / "three" / "LICENSE.txt").is_file()


def test_packaged_ui_guide_is_kept_in_build():
    project = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    build = project["tool"]["neko"]["build"]
    assert "docs" not in build["exclude_dirs"]
    assert "docs/images" in build["exclude_dirs"]
    assert "docs/ASSET-PROGRESS.md" in build["exclude_files"]
    manifest = tomllib.loads((ROOT / "plugin.toml").read_text(encoding="utf-8"))
    guide = manifest["plugin"]["ui"]["guide"][0]["entry"]
    assert (ROOT / guide).is_file()
