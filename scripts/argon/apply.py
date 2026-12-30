"""Apply one optional AX6 style to the imported Argon source package."""
import argparse
import os
from pathlib import Path
import tempfile

CSS = Path("htdocs/luci-static/argon/css/cascade.css")
BEGIN = b"\n/* BEGIN AX6 APPEARANCE */\n"
END = b"\n/* END AX6 APPEARANCE */\n"
STYLES = ("original", "v1", "v2", "v3")


def compose(source, name):
    if name not in STYLES:
        raise ValueError("Unknown Argon style")
    base, marker, rest = source.partition(BEGIN)
    if END in base or (marker and (BEGIN in rest or rest.count(END) != 1 or not rest.endswith(END))):
        raise ValueError("Invalid AX6 style markers or edits after the style block")
    if name == "original":
        return base
    for token in (b"data-argon-mode", b".main-left", b".cbi-section", b"--surface-color"):
        if token not in base:
            raise ValueError("Unexpected Argon stylesheet, review the upstream layout")
    style = Path(__file__).with_name(name + ".css").read_bytes()
    return base + BEGIN + style + END


def apply(package, name):
    dest = package / CSS
    if (not (package / "Makefile").is_file() or dest.is_symlink()
            or package.resolve() not in dest.resolve().parents):
        raise ValueError("Expected an Argon source package with a local stylesheet")
    source = dest.read_bytes()
    result = compose(source, name)
    if result == source:
        return 0
    with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as stage:
        temp = Path(stage.name)
        try:
            stage.write(result)
            stage.flush()
            temp.chmod(dest.stat().st_mode & 0o777)
            os.replace(temp, dest)
        finally:
            temp.unlink(missing_ok=True)
    return len(result) - len(source)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("style", choices=STYLES)
    args = parser.parse_args()
    print(f"Argon {args.style}: {CSS} {apply(args.package, args.style):+d} bytes")
