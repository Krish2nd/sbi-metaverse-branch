#!/usr/bin/env bash
# Create a GitHub repo from this folder and publish it to GitHub Pages.
# Needs: git, and the GitHub CLI signed in with `gh auth login -s workflow`.
set -euo pipefail
cd "$(dirname "$0")"
name="${1:-sbi-metaverse-branch}"

login="$(gh api user --jq .login)"
id="$(gh api user --jq .id)"
repo="$login/$name"
gh auth setup-git

if gh repo view "$repo" >/dev/null 2>&1; then
  echo "$repo already exists. Choose another name: bash publish.sh other-name" >&2
  exit 1
fi

[ -d .git ] || git init -q -b main
git add -A
git diff --cached --quiet || git -c user.name="$login" -c user.email="$id+$login@users.noreply.github.com" \
  commit -q -m "SBI Metaverse Branch with GitHub Pages publishing"

gh repo create "$repo" --public --description "Interactive 3D bank branch walkthrough (unofficial demo)"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$repo.git"
git -c http.postBuffer=67108864 push -q -u origin main
# The workflow needs Pages enabled; it takes longer than this to get that far.
gh api --silent -X POST "repos/$repo/pages" -f build_type=workflow

echo "Pushed. Waiting for the first publish (a few minutes)..."
run=""
for _ in $(seq 20); do
  run="$(gh run list -R "$repo" --workflow pages.yml --limit 1 --json databaseId --jq '.[0].databaseId // empty' 2>/dev/null || true)"
  [ -n "$run" ] && break
  sleep 3
done
[ -n "$run" ] || { echo "No run found yet: https://github.com/$repo/actions" >&2; exit 1; }
gh run watch "$run" -R "$repo" --exit-status >/dev/null || { echo "Publish failed: https://github.com/$repo/actions/runs/$run" >&2; exit 1; }
echo "Live: $(gh api "repos/$repo/pages" --jq .html_url)"
