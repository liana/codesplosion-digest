#!/bin/sh
# Points this repo at .githooks. Every standard hook name passes through to a
# machine-wide hook of the same name, so global hooks keep running.
set -e
cd "$(git rev-parse --show-toplevel)/.githooks"
for hook in applypatch-msg commit-msg post-applypatch post-checkout post-commit post-merge \
  post-rewrite post-update pre-applypatch pre-auto-gc pre-merge-commit pre-push pre-rebase \
  prepare-commit-msg push-to-checkout sendemail-validate; do
  ln -sf _chain "$hook"
done
chmod +x _chain pre-commit
git config core.hooksPath .githooks
echo "Hooks installed: secret check on commit; machine-wide hooks still run."
