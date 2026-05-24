# Documentation

This directory contains the operational and background documentation that complements the runnable StudyVault codebase.

## Recommended Entry Points

- [../README.md](../README.md): product overview, local startup, and validation entrypoint
- [microservices.md](microservices.md): overview of the active microservices, support services, and Docker Compose topology
- [api.md](api.md): public API reference for the gateway-facing `/api/v1/...` routes
- [deployment.md](deployment.md): full local, LAN, and Cloudflare-backed deployment runbook
- [owasp-review.md](owasp-review.md): repo-grounded OWASP Top 10 baseline review with current controls and tracked gaps
- [../tests/README.md](../tests/README.md): test taxonomy, smoke workflow, and Playwright commands
- [../../IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md): current source of truth for ongoing feature rollout work

## Background and Historical Plans

- `execplans/studyvault-deployment-guide.md`: deployment-hardening plan and implementation record
- `execplans/studyvault-mvp.md`: historical MVP/background plan, useful for context but not the current rollout source of truth

The product requirements reference lives at the StudyVault root. The current implementation plan lives at the repository root.
