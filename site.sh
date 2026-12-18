#!/usr/bin/env bash
# Build the hosted copy, served at /snowcolumn/, into site/: the same build as dist/, plus a
# <base href="/snowcolumn/"> so the page also works at /snowcolumn with no slash (its paths are
# relative), and without the source map. After a deploy, check it with checks/site.mjs.
# build.sh empties dist/, so don't run this during a check.
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
rm -rf site
mkdir -p site
cp -r dist/. site/
rm -f site/main.js.map
sed -i '/^\/\/# sourceMappingURL=main\.js\.map$/d' site/main.js
sed -i 's|<meta charset="utf-8">|<meta charset="utf-8">\n<base href="/snowcolumn/">|' site/index.html
grep -q '<base href="/snowcolumn/">' site/index.html
# the page is unlisted, so stop if it has lost its noindex tag
if ! grep -q '<meta name="robots" content="noindex, nofollow">' site/index.html; then echo "site.sh: index.html has lost its noindex, nofollow tag" >&2; exit 1; fi
if grep -q sourceMappingURL site/main.js; then echo "site.sh: main.js still names its source map" >&2; exit 1; fi
echo "built site/ ($(du -sh site | cut -f1), $(find site -type f | wc -l) files) for /snowcolumn/"
