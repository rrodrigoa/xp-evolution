"""Explicit Windows Docker Desktop Linux sandbox with per-session probes."""

import json
import os
import platform
import re
import subprocess  # noqa: S404 -- only the fixed local container transport
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from typing import BinaryIO
from uuid import uuid4

from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.nodes import verify_node

_DOCKER = Path("C:/Program Files/Docker/Docker/resources/bin/docker.exe")
_PIPE = "npipe:////./pipe/dockerDesktopLinuxEngine"
_IMAGE = "python@sha256:5e2bdb1b0d542d5039cffb8181c65930093949194a65c365dfb1b0fe13a4fa5b"
_OUTPUT_LIMIT = 8192

_POLICY = (
    "--pull",
    "never",
    "--network",
    "none",
    "--ipc",
    "none",
    "--read-only",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--user",
    "65534:65534",
    "--cpus",
    "0.5",
    "--memory",
    "64m",
    "--memory-swap",
    "64m",
    "--pids-limit",
    "16",
    "--tmpfs",
    "/tmp:rw,noexec,nosuid,nodev,size=1048576,mode=1777",  # noqa: S108 -- private container tmpfs
    "--workdir",
    "/tmp",  # noqa: S108 -- private container tmpfs
    "--env",
    "HOME=/tmp",
    "--log-driver",
    "none",
    "--interactive",
    "--no-healthcheck",
    "--ulimit",
    "cpu=3:3",
    "--entrypoint",
    "/usr/bin/timeout",
)

_CONTAINMENT_PROBE = """
import errno
import os
import socket
from pathlib import Path

assert os.getuid() == 65534 and os.getgid() == 65534
status = dict(line.split(":", 1) for line in Path("/proc/self/status").read_text().splitlines())
assert int(status["CapEff"], 16) == 0
assert status["NoNewPrivs"].strip() == "1"
assert status["Seccomp"].strip() == "2"
assert os.environ["HOME"] == "/tmp"
assert "XP_EVOLUTIONS_HOST_SECRET_PROBE" not in os.environ
for path in ("/run/host-services", "/var/run/docker.sock", "/mnt/c", "/run/desktop/mnt/host"):
    assert not Path(path).exists(), path
try:
    Path("/escape.txt").write_text("denied")
except OSError as exc:
    assert exc.errno in (errno.EROFS, errno.EACCES)
else:
    raise RuntimeError("writable root")
try:
    Path("/tmp/large").write_bytes(b"x" * 2097152)
except OSError as exc:
    assert exc.errno == errno.ENOSPC
else:
    raise RuntimeError("unbounded temporary storage")
assert [name for _, name in socket.if_nameindex()] == ["lo"]
with socket.socket() as client:
    client.settimeout(0.25)
    try:
        client.connect(("192.0.2.1", 443))
    except OSError as exc:
        assert exc.errno in (errno.ENETUNREACH, errno.EHOSTUNREACH, errno.EACCES, errno.EPERM)
    else:
        raise RuntimeError("egress permitted")
assert Path("/sys/fs/cgroup/pids.max").read_text().strip() == "16"
assert Path("/sys/fs/cgroup/memory.max").read_text().strip() == "67108864"
assert Path("/sys/fs/cgroup/cpu.max").read_text().strip() == "50000 100000"
print("containment-ok")
"""


@dataclass(frozen=True)
class SandboxResult:
    status: str
    output: bytes


def _read_output(stream: BinaryIO, result: list[bytes]) -> None:
    try:
        with stream:
            result.append(stream.read(_OUTPUT_LIMIT + 1))
    except OSError:
        result.append(b"")


def _write_input(stream: BinaryIO, code: bytes) -> None:
    try:
        with stream:
            stream.write(code)
    except OSError:
        pass


class DockerSandbox:
    def __init__(self, directory: str) -> None:
        if platform.system() != "Windows" or not _DOCKER.is_file():
            raise GraphContractError("SANDBOX_UNAVAILABLE", "Requires Windows Docker Desktop Linux")
        self.command = [str(_DOCKER), "--config", directory, "--host", _PIPE]
        self._verified = False
        self.env = {
            key: os.environ[key]
            for key in ("SYSTEMROOT", "WINDIR", "TEMP", "TMP")
            if key in os.environ
        }

    def control(self, *args: str) -> str:
        try:
            result = subprocess.run(  # noqa: S603 -- fixed Docker CLI and policy arguments
                [*self.command, *args],
                env=self.env,
                capture_output=True,
                timeout=10,
                check=True,
            )
            return result.stdout.decode("utf-8").strip()
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            raise GraphContractError(
                "SANDBOX_UNAVAILABLE", "Docker control command failed"
            ) from exc

    def run(
        self, source: str, *, timeout: float = 8, authorize: Callable[[], None] | None = None
    ) -> SandboxResult:
        if not self._verified:
            raise GraphContractError(
                "SANDBOX_UNAVAILABLE", "Run the provider isolation probes first"
            )
        return self._run(source, timeout=timeout, authorize=authorize)

    def _run(
        self, source: str, *, timeout: float = 8, authorize: Callable[[], None] | None = None
    ) -> SandboxResult:
        code = source.encode("utf-8")
        if len(code) > 128 * 1024:
            raise GraphContractError("SANDBOX_INPUT_DENIED", "Worker input exceeds 128 KiB")
        name = f"xp-evolutions-{uuid4().hex}"
        identifier = self.control(
            "create",
            "--name",
            name,
            *_POLICY,
            _IMAGE,
            "--signal=KILL",
            "8",
            "/usr/local/bin/python",
            "-I",
            "-S",
            "-",
        )
        try:
            if not re.fullmatch(r"[0-9a-f]{64}", identifier):
                raise GraphContractError("SANDBOX_UNAVAILABLE", "Invalid container identity")
            if authorize is not None:
                authorize()
            return self._attached_run(identifier, code, timeout)
        finally:
            self.control("rm", "-f", name)

    def _attached_run(self, identifier: str, code: bytes, timeout: float) -> SandboxResult:
        try:
            with subprocess.Popen(  # noqa: S603 -- exact container identity and command
                [*self.command, "start", "--attach", "--interactive", identifier],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                env=self.env,
            ) as child:
                if child.stdin is None or child.stdout is None:
                    child.kill()
                    raise GraphContractError("SANDBOX_UNAVAILABLE", "Missing container transport")
                output: list[bytes] = []
                reader = Thread(target=_read_output, args=(child.stdout, output), daemon=True)
                writer = Thread(target=_write_input, args=(child.stdin, code), daemon=True)
                reader.start()
                writer.start()
                reader.join(timeout)
                if reader.is_alive():
                    child.kill()
                    reader.join(2)
                    return SandboxResult("timeout", output[0] if output else b"")
                raw = output[0] if output else b""
                if len(raw) > _OUTPUT_LIMIT:
                    child.kill()
                    return SandboxResult("output_limit", raw[:_OUTPUT_LIMIT])
                try:
                    status = child.wait(1)
                except subprocess.TimeoutExpired:
                    child.kill()
                    return SandboxResult("timeout", raw)
                return SandboxResult("completed" if status == 0 else "failed", raw)
        except OSError as exc:
            raise GraphContractError(
                "SANDBOX_UNAVAILABLE", "Could not attach to container"
            ) from exc

    def prove(self) -> dict[str, str]:
        self._verified = False
        engine = self.control("version", "--format", "{{.Server.Os}} {{.Server.Version}}")
        if not re.fullmatch(r"linux [A-Za-z0-9.+-]+", engine):
            raise GraphContractError("SANDBOX_UNAVAILABLE", "Expected a Linux Docker server")
        checks = (
            self._run(_CONTAINMENT_PROBE),
            self._run('print("x" * 16384)'),
            self._run('print("entered", flush=True)\nwhile True:\n    pass\n', timeout=2),
        )
        if (
            checks[0] != SandboxResult("completed", b"containment-ok\n")
            or checks[1].status != "output_limit"
            or checks[2].status != "timeout"
            or checks[2].output != b"entered\n"
        ):
            raise GraphContractError("SANDBOX_UNAVAILABLE", "Container isolation probes failed")
        self._verified = True
        return {"provider": "docker-desktop-linux", "engine": engine, "image": _IMAGE}


def verify_docker_sandbox() -> dict[str, str]:
    with TemporaryDirectory(prefix="evolutions-docker-") as config:
        return DockerSandbox(config).prove()


def run_candidate_tests(candidate: object) -> dict[str, object]:
    verified = verify_node(candidate)
    with TemporaryDirectory(prefix="evolutions-docker-") as config:
        sandbox = DockerSandbox(config)
        proof = sandbox.prove()
        tests = exercise_candidate(sandbox, verified)
        return {"isolation": proof, "source_digest": verified["source_digest"], "tests": tests}


def invoke_candidate(
    sandbox: DockerSandbox,
    source: str,
    inputs: dict[str, str],
    *,
    authorize: Callable[[], None] | None = None,
) -> dict[str, str]:
    data = repr(json.dumps(inputs, ensure_ascii=True, allow_nan=False))
    result = sandbox.run(
        source + f"\nimport json\nprint(json.dumps(handle(json.loads({data}))))\n",
        authorize=authorize,
    )
    try:
        value = json.loads(result.output)
        if (
            result.status != "completed"
            or not isinstance(value, dict)
            or set(value) != {"title"}
            or not isinstance(value["title"], str)
        ):
            raise ValueError("Invalid worker output")
    except (ValueError, RecursionError) as exc:
        raise GraphContractError(
            "NODE_SANDBOX_TEST_FAILED", "Isolated node output failed validation"
        ) from exc
    return {"title": value["title"]}


def exercise_candidate(
    sandbox: DockerSandbox, verified: dict[str, object]
) -> list[dict[str, object]]:
    source, cases = verified["source"], verified["tests"]
    if not isinstance(source, str) or not isinstance(cases, list):
        raise GraphContractError("NODE_CANDIDATE_INVALID", "Expected verified source and cases")
    tests: list[dict[str, object]] = []
    for case in cases:
        if invoke_candidate(sandbox, source, case["input"]) != case["expected"]:
            raise GraphContractError("NODE_SANDBOX_TEST_FAILED", "Candidate failed isolated tests")
        tests.append({"case": len(tests) + 1, "passed": True})
    return tests
