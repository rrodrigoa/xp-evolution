# Security policy

XP Evolver processes untrusted websites, model output, skills, MCP descriptions, and generated code. No reported vulnerability should require an agent to execute untrusted payloads outside verified isolation. **Do not submit credentials or private user data in public reports.**

Security controls and risk classification: [docs/security/THREAT_MODEL.md](docs/security/THREAT_MODEL.md). During MVP development, disclose privately to repository maintainers through GitHub private vulnerability reporting (enable in repository settings); if unavailable, request a private channel first. Include minimal reproduction, affected version/commit, threat boundary, and mitigations. Do not run penetration tests against third-party systems without authorization.

Supported security maintenance policy must be declared before public release; until then, prototype code is not suitable for high-trust or production desktop automation.
