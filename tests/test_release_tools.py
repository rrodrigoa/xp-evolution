import pytest

from tools.verify_testpypi import artifact_urls

WHEEL = "xp_evolutions-0.1.0-py3-none-any.whl"
SDIST = "xp_evolutions-0.1.0.tar.gz"
EXPECTED = {WHEEL: "a" * 64, SDIST: "b" * 64}


def _metadata():
    return {
        "urls": [
            {
                "filename": name,
                "url": f"https://test-files.pythonhosted.org/packages/{name}",
                "digests": {"sha256": digest},
            }
            for name, digest in EXPECTED.items()
        ]
    }


def test_testpypi_verifier_requires_exact_wheel_and_sdist():
    metadata = _metadata()
    assert set(artifact_urls(metadata, EXPECTED)) == set(EXPECTED)
    metadata["urls"].pop()
    with pytest.raises(ValueError, match="missing"):
        artifact_urls(metadata, EXPECTED)


@pytest.mark.parametrize(
    "patch",
    [
        {"url": "https://example.invalid/foreign.whl"},
        {"digests": {"sha256": "0" * 64}},
        {"filename": ["forged"]},
    ],
)
def test_testpypi_verifier_denies_unreviewed_metadata(patch):
    metadata = _metadata()
    metadata["urls"][0].update(patch)
    with pytest.raises(ValueError):
        artifact_urls(metadata, EXPECTED)
