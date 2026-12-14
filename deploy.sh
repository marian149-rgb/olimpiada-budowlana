#!/usr/bin/env bash
# Publikacja na GitHub Pages: https://marian149-rgb.github.io/olimpiada-budowlana/
set -euo pipefail
cd "$(dirname "$0")"
REPO=marian149-rgb/olimpiada-budowlana
URL=https://marian149-rgb.github.io/olimpiada-budowlana/
gh auth status
gh repo create "$REPO" --public --source=. --remote=origin --push --description "Trening do Olimpiady Wiedzy o Procesie Inwestycyjno-Budowlanym (PWA)"
gh api -X POST "repos/$REPO/pages" -f "source[branch]=main" -f "source[path]=/docs" || gh api -X PUT "repos/$REPO/pages" -f "source[branch]=main" -f "source[path]=/docs"
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$URL" || true)
  echo "Pages: $code"; [ "$code" = "200" ] && break; sleep 10
done
(cd tests && node e2e.js "$URL")
