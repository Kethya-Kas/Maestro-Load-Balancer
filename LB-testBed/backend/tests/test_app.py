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

    def test_health_response_is_json(self, client):
        r = client.get("/health")
        assert r.content_type == "application/json"

    def test_health_backend_name_matches_env(self, client):
        r = client.get("/health")
        data = r.get_json()
        assert data["backend"] == "test-backend"

    def test_health_status_value_is_healthy(self, client):
        r = client.get("/health")
        data = r.get_json()
        assert data["status"] == "healthy"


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

    def test_index_response_is_json(self, client):
        r = client.get("/")
        assert r.content_type == "application/json"

    def test_index_backend_name_matches_env(self, client):
        r = client.get("/")
        data = r.get_json()
        assert data["backend"] == "test-backend"

    def test_index_message_includes_backend_name(self, client):
        r = client.get("/")
        data = r.get_json()
        assert "test-backend" in data["message"]

    def test_index_processing_time_is_zero_with_no_sleep(self, client):
        r = client.get("/")
        data = r.get_json()
        assert data["processing_time_ms"] == 0

    def test_index_unique_request_id_propagated(self, client):
        unique_id = "unique-test-id-xyz-9876"
        r = client.get("/", headers={"X-Request-Id": unique_id})
        data = r.get_json()
        assert data["request_id"] == unique_id


class TestSysMetrics:
    """Tests for GET /sys-metrics (real-time system metrics polled by the load balancer)."""

    def test_sys_metrics_returns_200(self, client):
        r = client.get("/sys-metrics")
        assert r.status_code == 200

    def test_sys_metrics_response_is_json(self, client):
        r = client.get("/sys-metrics")
        assert r.content_type == "application/json"

    def test_sys_metrics_has_all_required_fields(self, client):
        r = client.get("/sys-metrics")
        data = r.get_json()
        assert data is not None
        assert "cpu" in data
        assert "memory" in data
        assert "queue_depth" in data
        assert "storage" in data

    def test_sys_metrics_cpu_in_valid_range(self, client):
        r = client.get("/sys-metrics")
        data = r.get_json()
        assert 0.0 <= data["cpu"] <= 1.0

    def test_sys_metrics_memory_in_valid_range(self, client):
        r = client.get("/sys-metrics")
        data = r.get_json()
        assert 0.0 <= data["memory"] <= 1.0

    def test_sys_metrics_queue_depth_non_negative(self, client):
        r = client.get("/sys-metrics")
        data = r.get_json()
        assert data["queue_depth"] >= 0

    def test_sys_metrics_storage_in_valid_range(self, client):
        r = client.get("/sys-metrics")
        data = r.get_json()
        assert 0.0 <= data["storage"] <= 1.0

    def test_sys_metrics_queue_depth_is_integer(self, client):
        r = client.get("/sys-metrics")
        data = r.get_json()
        assert isinstance(data["queue_depth"], int)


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

    def test_metrics_contains_help_and_type_comments(self, client):
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        assert "# HELP" in text
        assert "# TYPE" in text

    def test_metrics_counter_increments_after_requests(self, client):
        for _ in range(3):
            client.get("/")
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        assert 'app_requests_total{method_path="GET /"}' in text

    def test_metrics_records_duration_sum_after_request(self, client):
        client.get("/health")
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        assert "app_request_duration_seconds_sum" in text

    def test_metrics_records_duration_count_after_request(self, client):
        client.get("/health")
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        assert "app_request_duration_seconds_count" in text


class TestObservabilityIntegration:
    """Integration tests: verify metrics accumulate correctly across multiple endpoints."""

    def test_each_endpoint_appears_in_metrics(self, client):
        client.get("/health")
        client.get("/")
        client.get("/sys-metrics")
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        assert "GET /health" in text
        assert "GET /" in text
        assert "GET /sys-metrics" in text

    def test_request_count_matches_actual_calls(self, client):
        for _ in range(5):
            client.get("/health")
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        for line in text.splitlines():
            if "app_requests_total" in line and "GET /health" in line:
                count = float(line.split()[-1])
                assert count >= 5
                break

    def test_duration_sum_is_positive_after_requests(self, client):
        client.get("/")
        r = client.get("/metrics")
        text = r.get_data(as_text=True)
        for line in text.splitlines():
            if "app_request_duration_seconds_sum" in line and "GET /" in line and "#" not in line:
                value = float(line.split()[-1])
                assert value > 0
                break

    def test_before_and_after_request_hooks_fire(self, client):
        r = client.get("/", headers={"X-Request-Id": "hook-test-id"})
        assert r.status_code == 200
        data = r.get_json()
        assert data["request_id"] == "hook-test-id"
