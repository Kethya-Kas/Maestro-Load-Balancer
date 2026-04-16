package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/websocket"
)

// newTestHandlers creates a balancer + hub + handler stack wired together for testing.
func newTestHandlers(t *testing.T) (*Balancer, *Hub, *Handlers) {
	t.Helper()
	bal := newTestBalancer(t)
	hub := NewHub()
	h := NewHandlers(bal, hub)
	return bal, hub, h
}

// ---- Hub ----

func TestHubAddRemoveCount(t *testing.T) {
	hub := NewHub()
	if hub.Count() != 0 {
		t.Fatalf("expected 0 clients, got %d", hub.Count())
	}

	// websocket.Conn is used purely as a map key in Add/Remove — nil is a valid key.
	var c *websocket.Conn
	hub.Add(c)
	if hub.Count() != 1 {
		t.Fatalf("expected 1 after Add, got %d", hub.Count())
	}
	hub.Remove(c)
	if hub.Count() != 0 {
		t.Fatalf("expected 0 after Remove, got %d", hub.Count())
	}
}

func TestHubBroadcast_EmptyHub(t *testing.T) {
	hub := NewHub()
	// Should not panic when there are no clients.
	hub.Broadcast([]byte(`{"test":true}`))
}

// ---- GET /api/backends ----

func TestHandlerListBackends_Empty(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("GET", "/api/backends", nil)
	rr := httptest.NewRecorder()
	h.ListBackends(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	var result []BackendView
	if err := json.NewDecoder(rr.Body).Decode(&result); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(result) != 0 {
		t.Fatalf("expected empty list, got %d items", len(result))
	}
}

func TestHandlerListBackends_WithBackends(t *testing.T) {
	bal, _, h := newTestHandlers(t)
	bal.AddBackend("b1", "http://localhost:9001")
	bal.AddBackend("b2", "http://localhost:9002")

	req := httptest.NewRequest("GET", "/api/backends", nil)
	rr := httptest.NewRecorder()
	h.ListBackends(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	var result []BackendView
	if err := json.NewDecoder(rr.Body).Decode(&result); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(result) != 2 {
		t.Fatalf("expected 2 backends, got %d", len(result))
	}
}

// ---- POST /api/backends ----

func TestHandlerAddBackend_Valid(t *testing.T) {
	_, _, h := newTestHandlers(t)
	body := `{"name":"b1","url":"http://localhost:9001"}`
	req := httptest.NewRequest("POST", "/api/backends", bytes.NewBufferString(body))
	rr := httptest.NewRecorder()
	h.AddBackend(rr, req)

	if rr.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d", rr.Code)
	}
}

func TestHandlerAddBackend_MissingName(t *testing.T) {
	_, _, h := newTestHandlers(t)
	body := `{"url":"http://localhost:9001"}`
	req := httptest.NewRequest("POST", "/api/backends", bytes.NewBufferString(body))
	rr := httptest.NewRecorder()
	h.AddBackend(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rr.Code)
	}
}

func TestHandlerAddBackend_MissingURL(t *testing.T) {
	_, _, h := newTestHandlers(t)
	body := `{"name":"b1"}`
	req := httptest.NewRequest("POST", "/api/backends", bytes.NewBufferString(body))
	rr := httptest.NewRecorder()
	h.AddBackend(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rr.Code)
	}
}

func TestHandlerAddBackend_InvalidJSON(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("POST", "/api/backends", bytes.NewBufferString("not-json"))
	rr := httptest.NewRecorder()
	h.AddBackend(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rr.Code)
	}
}

// ---- DELETE /api/backends/{name} ----

func TestHandlerRemoveBackend_Exists(t *testing.T) {
	bal, _, h := newTestHandlers(t)
	bal.AddBackend("b1", "http://localhost:9001")

	req := httptest.NewRequest("DELETE", "/api/backends/b1", nil)
	req.SetPathValue("name", "b1")
	rr := httptest.NewRecorder()
	h.RemoveBackend(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
}

func TestHandlerRemoveBackend_NotFound(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("DELETE", "/api/backends/ghost", nil)
	req.SetPathValue("name", "ghost")
	rr := httptest.NewRecorder()
	h.RemoveBackend(rr, req)

	if rr.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rr.Code)
	}
}

// ---- GET /api/decisions ----

func TestHandlerListDecisions_Empty(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("GET", "/api/decisions", nil)
	rr := httptest.NewRecorder()
	h.ListDecisions(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
}

func TestHandlerListDecisions_WithLimit(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("GET", "/api/decisions?limit=5", nil)
	rr := httptest.NewRecorder()
	h.ListDecisions(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
}

func TestHandlerListDecisions_InvalidLimit(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("GET", "/api/decisions?limit=abc", nil)
	rr := httptest.NewRecorder()
	h.ListDecisions(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 with default limit, got %d", rr.Code)
	}
}

// ---- GET /api/stats ----

func TestHandlerGetStats(t *testing.T) {
	bal, _, h := newTestHandlers(t)
	bal.AddBackend("b1", "http://localhost:9001")

	req := httptest.NewRequest("GET", "/api/stats", nil)
	rr := httptest.NewRecorder()
	h.GetStats(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	var result map[string]any
	if err := json.NewDecoder(rr.Body).Decode(&result); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if _, ok := result["totalRequests"]; !ok {
		t.Fatal("missing totalRequests field")
	}
	if _, ok := result["backendCount"]; !ok {
		t.Fatal("missing backendCount field")
	}
}

// ---- GET /api/model/weights ----

func TestHandlerGetWeights(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("GET", "/api/model/weights", nil)
	rr := httptest.NewRecorder()
	h.GetWeights(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	var w Weights
	if err := json.NewDecoder(rr.Body).Decode(&w); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if w.Base != DefaultWeights.Base {
		t.Fatalf("expected default base weight %.0f, got %.0f", DefaultWeights.Base, w.Base)
	}
}

// ---- PUT /api/model/weights ----

func TestHandlerUpdateWeights_Valid(t *testing.T) {
	_, _, h := newTestHandlers(t)
	body := `{"base":5,"cpuFactor":50,"queueFactor":1,"memoryFactor":10,"storageFactor":5}`
	req := httptest.NewRequest("PUT", "/api/model/weights", bytes.NewBufferString(body))
	rr := httptest.NewRecorder()
	h.UpdateWeights(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	var w Weights
	if err := json.NewDecoder(rr.Body).Decode(&w); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if w.Base != 5 {
		t.Fatalf("expected base=5, got %.0f", w.Base)
	}
}

func TestHandlerUpdateWeights_InvalidJSON(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("PUT", "/api/model/weights", bytes.NewBufferString("bad"))
	rr := httptest.NewRecorder()
	h.UpdateWeights(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rr.Code)
	}
}

// ---- GET /api/mode ----

func TestHandlerGetMode_DefaultRoundRobin(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("GET", "/api/mode", nil)
	rr := httptest.NewRecorder()
	h.GetMode(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	var result map[string]string
	json.NewDecoder(rr.Body).Decode(&result)
	if result["mode"] != "round-robin" {
		t.Fatalf("expected round-robin, got %s", result["mode"])
	}
}

// ---- PUT /api/mode ----

func TestHandlerSetMode_AI(t *testing.T) {
	bal, _, h := newTestHandlers(t)
	req := httptest.NewRequest("PUT", "/api/mode", bytes.NewBufferString(`{"mode":"ai"}`))
	rr := httptest.NewRecorder()
	h.SetMode(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	if bal.GetMode() != "ai" {
		t.Fatalf("expected mode=ai, got %s", bal.GetMode())
	}
}

func TestHandlerSetMode_RoundRobin(t *testing.T) {
	bal, _, h := newTestHandlers(t)
	bal.SetMode("ai")
	req := httptest.NewRequest("PUT", "/api/mode", bytes.NewBufferString(`{"mode":"round-robin"}`))
	rr := httptest.NewRecorder()
	h.SetMode(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
	if bal.GetMode() != "round-robin" {
		t.Fatalf("expected round-robin, got %s", bal.GetMode())
	}
}

func TestHandlerSetMode_InvalidMode(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("PUT", "/api/mode", bytes.NewBufferString(`{"mode":"chaos"}`))
	rr := httptest.NewRecorder()
	h.SetMode(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rr.Code)
	}
}

func TestHandlerSetMode_InvalidJSON(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("PUT", "/api/mode", bytes.NewBufferString("bad"))
	rr := httptest.NewRecorder()
	h.SetMode(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rr.Code)
	}
}

// ---- GET /api/mode-comparison ----

func TestHandlerGetModeComparison(t *testing.T) {
	_, _, h := newTestHandlers(t)
	req := httptest.NewRequest("GET", "/api/mode-comparison", nil)
	rr := httptest.NewRecorder()
	h.GetModeComparison(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rr.Code)
	}
}

// ---- CORS middleware ----

func TestCORSHeaders(t *testing.T) {
	inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	handler := CORS(inner)

	req := httptest.NewRequest("GET", "/", nil)
	rr := httptest.NewRecorder()
	handler.ServeHTTP(rr, req)

	if rr.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatal("missing CORS allow-origin header")
	}
}

func TestCORSPreflight(t *testing.T) {
	inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	handler := CORS(inner)

	req := httptest.NewRequest("OPTIONS", "/api/backends", nil)
	rr := httptest.NewRecorder()
	handler.ServeHTTP(rr, req)

	if rr.Code != http.StatusNoContent {
		t.Fatalf("expected 204 for OPTIONS preflight, got %d", rr.Code)
	}
}

// ---- pollBackendMetrics (via fake metrics server) ----

func TestPollBackendMetrics_UpdatesMetrics(t *testing.T) {
	b := newTestBalancer(t)

	// Fake /sys-metrics server
	fakeServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"cpu":0.5,"memory":0.4,"queue_depth":2,"storage":0.3}`))
	}))
	defer fakeServer.Close()

	b.AddBackend("test", fakeServer.URL)

	b.pollBackendMetrics("test", fakeServer.URL+"/sys-metrics")

	b.mu.RLock()
	m := b.metrics["test"]
	cpu := m.CPU
	b.mu.RUnlock()

	if cpu != 0.5 {
		t.Fatalf("expected cpu=0.5, got %.2f", cpu)
	}
}

func TestPollBackendMetrics_UnreachableServer(t *testing.T) {
	b := newTestBalancer(t)
	// Should not panic on unreachable URL
	b.pollBackendMetrics("ghost", "http://127.0.0.1:19999/sys-metrics")
}
