# Research sources / reading list for Codex (retrieved 2026-11-11)

**Research protocol:** Check primary papers + official docs first. Capture URL, publication date, last update, architecture, license, maintenance, constraints, usable APIs, and potential conflicts. Before committing dependencies, review actual installed versions, vulnerabilities and SBOM. URLs are references, not licenses to copy implementation code.

## Primary research — evolution

1. AFlow (ICLR 2025), **workflow search with MCTS** — https://proceedings.iclr.cc/paper_files/paper/2025/hash/5492ecbce4439401798dcd2c90be94cd-Abstract-Conference.html ; https://arxiv.org/abs/2410.10762 ; implementation in MetaGPT https://github.com/geekan/MetaGPT
2. Automated Design of Agentic Systems (ADAS), **meta-agent search in code** — https://arxiv.org/abs/2408.08435
3. Darwin Gödel Machine, **self-editing archive and empirical selection** — https://arxiv.org/abs/2505.22954 ; https://github.com/kew-lab/darwin-godel-machine
4. EvoAgentX (EMNLP 2025 demo), **modular optimizer integration** — https://aclanthology.org/2025.emnlp-demos.47/ ; https://github.com/ANative-Lab/EvoAgentX
5. GEPA, **reflective feedback for textual artifacts** — https://github.com/gepa-ai/gepa ; https://github.com/stanfordnlp/dspy/blob/main/docs/docs/getting-started/gepa-optimization.md
6. Agent0, **curriculum-executor co-evolution with model updates** — https://arxiv.org/abs/2511.16043 ; https://github.com/aiming-lab/Agent0
7. Survey: Self-Evolving Coding Agents (Aug–Sep 2026) — https://arxiv.org/abs/2608.03392 ; https://github.com/zhouhao1024/Awesome-Self-Evolving-Coding-Agents
8. Survey: Agent Skill Evaluation and Evolution (2026) — https://arxiv.org/abs/2606.11435 ; https://github.com/Cassie07/AgentSkill_Survey
9. Survey: A Survey of Self-Evolving Agents (2025) — https://arxiv.org/abs/2507.21046
10. OpenEvolve archive/evaluation — https://github.com/algorithmicsuperintelligence/openevolve

## Frameworks / runtimes / standards

11. LangGraph Python graph API/migrations — https://docs.langchain.com/oss/python/langgraph/graph-api ; repo docs https://github.com/langchain-ai/docs/blob/main/src/oss/langgraph/graph-api.mdx
12. LangGraph checkpointing/interrupts — https://github.com/langchain-ai/langgraphjs/blob/main/docs/docs/concepts/persistence.md ; https://langchain-ai.github.io/langgraph/concepts/breakpoints/
13. OpenHands SDK architecture — https://github.com/OpenHands/docs/blob/main/sdk/arch/agent.mdx
14. OpenHands Agent Canvas desktop/backend boundaries — https://github.com/OpenHands/OpenHands/blob/main/docs/architecture.md
15. Microsoft Agent Framework, **AutoGen successor** — https://learn.microsoft.com/en-us/agent-framework/overview/ ; archive notice https://github.com/microsoft/autogen
16. OpenAI Agents SDK tracing and agent lifecycle — https://developers.openai.com/api/docs/guides/agents/running-agents ; https://developers.openai.com/api/docs/guides/agents/integrations-observability
17. Agent Skills open specification — https://agentskills.io/specification ; https://github.com/agentskills/agentskills
18. MCP official auth guidance (2026-07-28 snapshot) — https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/basic/authorization/security-considerations.mdx

## Security / desktop / packaging

19. OWASP agentic risk mapping and 2026 incidents — https://genai.owasp.org/2026/10/08/genai-and-agentic-ai-exploit-roundup-q3-2026/ ; https://genai.owasp.org/2026/07/08/genai-and-agentic-ai-exploit-roundup-q2-2026/
20. Tauri v2 capabilities — https://v2.tauri.app/security/capabilities/
21. Tauri sidecar binaries — https://v2.tauri.app/develop/sidecar/
22. Playwright browser automation — https://github.com/microsoft/playwright
23. Microsoft UFO native Windows desktop agent — https://github.com/microsoft/UFO
24. OSWorld 2.1 (2026 recommended release), long-horizon desktop benchmarks — https://github.com/xlang-ai/OSWorld-V2 ; **pin benchmark code/tasks/assets/website/container image together**
25. PyPI trusted publishing and verification — https://docs.pypi.org/trusted-publishers/using-a-publisher/ ; https://docs.pypi.org/trusted-publishers/security-model/
26. GitHub artifact attestations — https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations
27. Python packaging publication guide — https://packaging.python.org/en/latest/guides/publishing-package-distribution-releases-using-github-actions-ci-cd-workflows/

## Local XP libraries to audit (do not assume current local state)

- https://github.com/rrodrigoa/xp-libs-langvision — public remote README currently says UI/YAML LangGraph composer and SDK; audit local source for actual APIs.
- https://github.com/rrodrigoa/xp-libs-analytics — compare Python CI/test/coverage/release scripts; its 2026-11-11 public remote pyproject reported version 0.4.0, not a promise of current local state.
- Other XP Libs runtime/security libraries may provide reusable patterns; explicit package/file review and licensing required.

## Codex literature-review deliverable

Create `docs/evidence/literature-review.md`: for each of the first 10 references, method, performance metric, task, budget, limitations, publicly available code, relevant component, adoption decision (build/buy/learn/reject), and verified dependency/license status. Do not re-use copyrighted papers/code verbatim. At implementation time check for relevant post-2026 research and update this file as an ADR; the November 2026 baseline is not immutable knowledge.
