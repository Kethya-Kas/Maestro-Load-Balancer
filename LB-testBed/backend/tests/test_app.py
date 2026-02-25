"""
Automated tests for the load-balanced backend API (health, index, metrics, logging).
"""
import pytest


class TestHealth:
    """Tests for GET /health."""

    def test_health_returns_200(self, client):
        r = client.get("/health")
        assert r.status_code == 200

    def test_health_json_has_status_and_backend(self, client):
        r = client.get("/health")
        data = r.get_json()
        assert data is not None
        assert data.get("status") == "healthy"
        assert "backend" in data


class TestIndex:
    """Tests for GET /."""

    def test_index_returns_200(self, client):
        r = client.get("/")
        assert r.status_code == 200

    def test_index_json_has_required_fields(self, client):
        r = client.get("/")
        data = r.get_json()
        assert data is not None
        assert "message" in data
        assert "backend" in data
        assert "request_id" in data
        assert "processing_time_ms" in data

    def test_index_echoes_request_id_from_header(self, client):
        r = client.get("/", headers={"X-Request-Id": "test-id-123"})
        data = r.get_json()
        assert data.get("request_id") == "test-id-123"

    def test_index_uses_unknown_when_no_request_id(self, client):
        r = client.get("/")
        data = r.get_json()
        assert data.get("request_id") == "unknown"


class TestMetrics:
    """Tests for GET /metrics (observability)."""

    def test_metrics_returns_200(self, client):
        r = client.get("/metrics")
        assert r.status_code == 200

    def test_metrics_content_type_is_text_plain(self, client):
        r = client.get("/metrics")
        assert r.content_type.startswith("text/plain")

    def test_metrics_contains_prometheus_style_counters(self, client):
        client.get("/")
        client.get("/health")
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        assert "app_requests_total" in text
        assert "app_request_duration_seconds" in text
