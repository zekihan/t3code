#!/usr/bin/env bash
# Exercise source preparation on two local revisions, stopping before any service starts.
set -euo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null GIT_ALLOW_PROTOCOL=file
export PATH="$tmp/bin:$PATH" T3_BIN=/bin/false T3_RIG_LAN_IP=192.0.2.1 T3_MESH_REPO="$tmp/repo"

git init -q -b main "$tmp/repo"
cd "$tmp/repo"
git config user.name Test
git config user.email test@example.invalid
cp "$here/run.sh" .
echo 'package main' >rig.go
fixtures=apps/server/src/orchestration-v2/testkit/fixtures
mkdir -p "$tmp/bin" apps/server/scripts "$fixtures"
echo 0.1.0 >VERSION
touch removed.go apps/server/scripts/dev-replay-agent.ts "$fixtures/removed" "$fixtures/kept"
git add VERSION removed.go apps
git commit -qm 'Add fixture sources'
git rm -q removed.go "$fixtures/removed"
git commit -qm 'Retire a source and a replay fixture'

cat >"$tmp/bin/go" <<'EOF'
#!/usr/bin/env bash
if [[ $1 == vet ]]; then
  [[ -f cmd/emulator-rig/rig.go ]] || exit 1
  if [[ -f removed.go ]]; then echo old-mesh; else echo new-mesh; fi
fi
EOF
cat >"$tmp/bin/node" <<'EOF'
#!/usr/bin/env bash
fixtures=${3%/scripts/*}/src/orchestration-v2/testkit/fixtures
[[ -f $3 && -f $fixtures/kept ]] || exit 1
if [[ -f $fixtures/removed ]]; then echo old-fixtures; else echo new-fixtures; fi
exit 42
EOF
chmod +x "$tmp/bin/go" "$tmp/bin/node"

check_sources() {
  local actual status=0
  actual=$(T3_MESH_REF=$1 T3_CANDIDATE_REF=$1 ./run.sh "$tmp/rig") || status=$?
  if [[ $status != 42 || $actual != "$2" ]]; then
    printf 'FAIL preparing %s (exit %s)\nexpected:\n%s\nactual:\n%s\n' "$1" "$status" "$2" "$actual" >&2
    exit 1
  fi
}
check_sources HEAD~1 $'old-mesh\nold-fixtures'
touch "$tmp/rig/workspace/keep"
check_sources HEAD $'new-mesh\nnew-fixtures'
test -f "$tmp/rig/workspace/keep"
test -z "$(find "$tmp/rig" -maxdepth 1 -name 'sources.*' -print -quit)"
echo "Rig source checks passed"
