# ADR-003 — Generated code isolation

V15 enables an explicit Windows development path for Docker Desktop's Linux
engine. The trusted host binds to the fixed local engine pipe with a fresh
configuration directory, a pinned public CPython image, and no implicit pull.
The worker starts as an unprivileged user with a read-only root, a small tmpfs,
no host mounts, no inherited credentials, no network and constrained cgroups.
The host bounds stdout and time and removes the container after each invocation.

Each session must repeat the containment, output and timeout probes before any
candidate source is passed to the worker. The CLI defaults to a denied provider.
An operator explicitly chooses the Docker backend. Other operating systems
require their own independently verified provider. V15 evidence covers the
recorded Windows host and image, with the broader P2 release gate open.
