"""Pytest fixtures for backend API tests."""
import os
import sys

import pytest

# Ensure app is importable when pytest is run from any cwd (e.g. repo root).
_backend_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _backend_root not in sys.path:
    sys.path.insert(0, _backend_root)


@pytest.fixture(autouse=True)
def set_test_env(monkeypatch):
    """Use fixed env so tests don't depend on external NAME/BASE_SLEEP_MS."""
    monkeypatch.setenv("NAME", "test-backend")
    monkeypatch.setenv("BASE_SLEEP_MS", "0")


@pytest.fixture
def client():
    """Flask test client; app is imported after env is patched."""
    from app import app as flask_app
    flask_app.config["TESTING"] = True
    with flask_app.test_client() as c:
        yield c
