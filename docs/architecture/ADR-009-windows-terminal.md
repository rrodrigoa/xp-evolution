# ADR-009 — Windows interactive PowerShell

The terminal brief uses ConPTY under the operator's Windows identity.
ConPTY provides terminal I/O and the initial working directory. An interactive
PowerShell process still has the operator's filesystem, process, and network
authority, and a workspace grant does not restrict commands after launch.
The repository requires independent containment before an agent can send
arbitrary text or keys to a shell.

Keep the PowerShell and ConPTY process inside a verified Windows provider,
with a disposable workspace copy, no host mounts or credentials, denied
egress, resource quotas, and bounded teardown. A plain host PowerShell
process and the existing Linux one-shot runner cannot supply that boundary.
Verify the Windows provider with adversarial filesystem, network, credential,
and lifecycle checks before exposing it to a model.

Use the existing standalone capability host and its approval flow. Bind live
sessions to the trusted workspace grant and conversation, and revoke them
when the grant expires or is revoked. Session IDs and model-supplied paths
carry no authority. Use a Node worker with `node-pty` and
`@xterm/headless` to publish rendered screen revisions after parser
completion. Bound output and history before exposing them to the model.

The first acceptance increment exercises open, input, screen, and close.
It creates a Git repository in a disposable fixture and checks the rendered
prompt for the current branch. Subsequent increments add bounded wait and
raw output, keys and resize, then register the tools with the capability host.
