# Just orchestrates workflows; mise only selects tools. No mise tasks.
default:
    @just --list

install:
    pnpm install --frozen-lockfile

hooks:
    node scripts/tooling/install-hooks.mjs

format:
    pnpm format

format-check:
    pnpm format:check

lint:
    pnpm lint

type-check:
    pnpm type-check

test:
    pnpm test

secrets:
    gitleaks git --redact --no-banner

# Same non-mutating checks used in GitHub Actions.
ci: format-check lint type-check test secrets
