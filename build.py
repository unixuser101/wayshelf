"""Builds Wayshelf for a website: a copy of app/ in dist/ with a version stamped in, so phones pick up each new version.

    python build.py

Put dist/wayshelf on a website with HTTPS, and dist/wayshelf-update beside it (the page that helps a phone stuck on an old
version). The version comes from the files alone, so an unchanged app keeps its version.
"""
import hashlib
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP, DIST = HERE / 'app', HERE / 'dist'
STAMPED = ('app.js', 'sw.js', 'index.html')     # these ask for the other files with the version in the address


def build():
    sys.path.insert(0, str(HERE / 'tools'))
    import build_collections
    import build_help
    import build_places
    for part in (build_help, build_collections, build_places):
        part.build()
    files = sorted(p for p in APP.rglob('*') if p.is_file())
    digest = hashlib.sha1()
    for p in files:
        digest.update(p.relative_to(APP).as_posix().encode()); digest.update(p.read_bytes())
    version = digest.hexdigest()[:10]
    if DIST.exists():
        shutil.rmtree(DIST)
    for p in files:
        rel = p.relative_to(APP).as_posix()
        dest = DIST / 'wayshelf' / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        if rel in STAMPED:
            dest.write_text(p.read_text(encoding='utf-8').replace('__BUILD__', version), encoding='utf-8', newline='\n')
        else:
            shutil.copyfile(p, dest)
    (DIST / 'wayshelf-update').mkdir()
    shutil.copyfile(HERE / 'update' / 'index.html', DIST / 'wayshelf-update' / 'index.html')
    return version, len(files)


if __name__ == '__main__':
    v, n = build()
    print(f'Built Wayshelf {v}: {n} files in {DIST}')
