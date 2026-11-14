def pytest_addoption(parser):
    group = parser.getgroup("local model smoke")
    group.addoption("--model-url", help="opt-in OpenAI-compatible loopback endpoint")
    group.addoption("--model-id", help="model ID served by the opt-in endpoint")
    parser.addoption(
        "--verify-docker-desktop", action="store_true", help="opt in to real Windows sandbox tests"
    )
