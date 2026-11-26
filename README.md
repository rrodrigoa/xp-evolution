# xp-evolution

Local Windows agent workspace, integrated from LangVision through V10. Includes
projects and scoped folder grants, immutable graph revisions, approval cards and
file diffs, Code Mode, task timelines, conversation memory, experience suggestions,
gated graph experiments, Windows tools, Historia, and Skill Atlas.

The app is runnable. Release acceptance is incomplete; see
[verification](RELEASE_VERIFICATION.md) and [remaining gaps](REMAINING_GAPS.md).

## Start on this machine

Node 24 is required. From `D:\Source\Git\xp-evolution`:

```powershell
npm start
```

Open http://127.0.0.1:8780. Both Thinking and Coding use `inkling-2-mini` at
`http://127.0.0.1:18781/v1`. Startup launches the compatible llama.cpp build in
`.runtime/llama-mainline/` and reads the original, unchanged model:
`C:\Users\rrodr\Downloads\Canvas2\Inkling-2-Mini-UD-Q4_K_XL.gguf`.
Stop the app with Ctrl+C to stop its managed model process.

The runtime executable and GGUF are deliberately excluded from the source ZIP.
For a fresh source extraction, install an **Inkling `inkling2_loop` compatible**
llama.cpp build and set `LANGVISION_LLAMA_SERVER_BIN` to its executable. Ordinary
llama.cpp builds that lack this architecture fail to load this GGUF. The model
path is defined in `standalone/server/inferenceConfig.js`.

```powershell
npm run setup
npm start
```

No folder access is granted by startup. Select a project and explicitly grant a
folder before requesting project tools. Mutations require exact approval. Native
built-ins are exposed to models only through `code.search` and `code.execute`;
connected MCP capabilities retain their existing permission flow.

## Checks

```powershell
cd standalone
npm run build         # TypeScript check followed by production bundling
npm test
npm run test:skills
npm run test:code-mode
npm run test:browser  # Disposable server, hidden Edge, screenshots in evidence/
$env:LANGVISION_TEST_CONPTY='1'
$env:LANGVISION_TEST_WEB_BROWSER='1'
npm test              # Includes actual Windows terminal and browser checks
```

Tests confine temporary files to this checkout. Browser checks use installed Edge.

## Visible API control and coding acceptance

The [local UI acceptance API](docs/UI_ACCEPTANCE_API.md) drives the visible page's
composer, Send, Stop and approval buttons. Its compact status, filtered diagnostics
and receipt endpoints support scripted investigation without repeatedly reading
the whole browser or exporting model thinking.

The [Tetris scenario](docs/TETRIS_ACCEPTANCE.md) runs the exact requested prompt,
checks real write hashes and behavior-test evidence, then runs independent game
contracts and a separate Windows keyboard/ConPTY test. The optional compact coding
graph reduces repeated planning handoffs while retaining ordinary permissions and
approval checks.
Model training, pre/post-training, LoRA and QLoRA are excluded from this release.

Skill imports default to dry-run and never enable a project skill automatically:

```powershell
node scripts/index-skills.mjs --root=D:\ReviewedCorpus --db=.\data\langvision.sqlite --source-id=local-corpus --report=manifest.json
# Review the manifest and license skip report, then add --apply=true explicitly.
```

Keep the database and project data together when backing up. Existing lowercase
`langvision` format identifiers and `LANGVISION_*` configuration names are retained
for compatibility; product branding is xp-evolution. Never copy workspace databases,
credential keys, node_modules, model weights or runtime logs into a source release.

Upstream base: `rrodrigoa/xp-libs-langvision` at
`697ed282745b34f02ff02f82dd585f08b35a59a9`. Downloaded V10 installer source and
intermediate outputs are retained under ignored `.integration/` for local audit.
