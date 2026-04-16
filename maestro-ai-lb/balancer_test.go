package main

import (
	"net/http/httptest"
	"os"
	"testing"
)

// ---- helpers ----

func newTestBalancer(t *testing.T) *Balancer {
	t.Helper()
	prev, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	tmp := t.TempDir()
	if err := os.Chdir(tmp); err != nil {
		t.Fatalf("chdir temp: %v", err)
	}
	t.Cleanup(func() {
		_ = os.Chdir(prev)
	})

	b := NewBalancer()
	t.Cleanup(func() {
		b.Close()
	})
	return b
}

func TestPredictUsesWeights(t *testing.T) {
	b := newTestBalancer(t)
	b.SetWeights(Weights{
		Base:          10,
		CPUFactor:     100,
		QueueFactor:   2,
		MemoryFactor:  20,
		StorageFactor: 5,
	})

	got := b.scoreBackend(0.5, 3, 0.25, 0.1)
	want := 10 + (0.5 * 100) + (3 * 2) + (0.25 * 20) + (0.1 * 5)
	if got != want {
		t.Fatalf("predict mismatch: got %v want %v", got, want)
	}
}

func TestChooseSelectsLowestPredictedLatency(t *testing.T) {
	b := newTestBalancer(t)

	if err := b.AddBackend("fast", "http://example.com"); err != nil {
		t.Fatalf("add backend fast: %v", err)
	}
	if err := b.AddBackend("slow", "http://example.org"); err != nil {
		t.Fatalf("add backend slow: %v", err)
	}

	b.mu.Lock()
	b.metrics["fast"] = &BackendMetrics{CPU: 0.1, QueueDepth: 1, Memory: 0.1, Storage: 0.1}
	b.metrics["slow"] = &BackendMetrics{CPU: 0.8, QueueDepth: 9, Memory: 0.8, Storage: 0.8}
	b.mu.Unlock()

	b.SetMode("ai")

	chosen, decision := b.choose()
	if chosen == nil || decision == nil {
		t.Fatal("expected backend choice, got nil")
	}
	if chosen.Name != "fast" {
		t.Fatalf("expected fast backend, got %s", chosen.Name)
	}

	if b.TotalRequests() != 1 {
		t.Fatalf("expected total requests 1, got %d", b.TotalRequests())
	}
}

func TestServeHTTPWithoutBackendsReturns503(t *testing.T) {
	b := newTestBalancer(t)

	req := httptest.NewRequest("GET", "/", nil)
	rr := httptest.NewRecorder()

	b.ServeHTTP(rr, req)

	if rr.Code != 503 {
		t.Fatalf("expected 503 when no backends, got %d", rr.Code)
	}
}

// ---- RemoveBackend ----

func TestRemoveBackend_Exists(t *testing.T) {
	b := newTestBalancer(t)
	b.AddBackend("b1", "http://localhost:9001")

	if !b.RemoveBackend("b1") {
		t.Fatal("expected RemoveBackend to return true for existing backend")
	}
	if len(b.ListBackends()) != 0 {
		t.Fatal("expected empty backend list after removal")
	}
}

func TestRemoveBackend_NotFound(t *testing.T) {
	b := newTestBalancer(t)
	if b.RemoveBackend("ghost") {
		t.Fatal("expected RemoveBackend to return false for unknown backend")
	}
}

// ---- ListBackends ----

func TestListBackends_Empty(t *testing.T) {
	b := newTestBalancer(t)
	if got := b.ListBackends(); len(got) != 0 {
		t.Fatalf("expected empty list, got %d", len(got))
	}
}

func TestListBackends_ReturnsAllBackends(t *testing.T) {
	b := newTestBalancer(t)
	b.AddBackend("b1", "http://localhost:9001")
	b.AddBackend("b2", "http://localhost:9002")

	got := b.ListBackends()
	if len(got) != 2 {
		t.Fatalf("expected 2 backends, got %d", len(got))
	}
}

// ---- GetWeights / GetMode ----

func TestGetWeightsReturnsDefaults(t *testing.T) {
	b := newTestBalancer(t)
	w := b.GetWeights()
	if w.Base != DefaultWeights.Base {
		t.Fatalf("expected base=%.0f, got %.0f", DefaultWeights.Base, w.Base)
	}
}

func TestGetModeDefaultIsRoundRobin(t *testing.T) {
	b := newTestBalancer(t)
	if mode := b.GetMode(); mode != "round-robin" {
		t.Fatalf("expected round-robin, got %s", mode)
	}
}

// ---- RecentDecisions ----

func TestRecentDecisions_EmptyInitially(t *testing.T) {
	b := newTestBalancer(t)
	if d := b.RecentDecisions(10); len(d) != 0 {
		t.Fatalf("expected 0 decisions, got %d", len(d))
	}
}

func TestRecentDecisions_AfterLogDecision(t *testing.T) {
	b := newTestBalancer(t)
	d := &Decision{Backend: "b1", Mode: "round-robin", PredictedLatency: 10}
	b.logDecision(d, 12.5)

	got := b.RecentDecisions(10)
	if len(got) != 1 {
		t.Fatalf("expected 1 decision, got %d", len(got))
	}
	if got[0].ActualLatencyMs != 12.5 {
		t.Fatalf("expected actual latency 12.5, got %.1f", got[0].ActualLatencyMs)
	}
}

func TestRecentDecisions_LimitIsRespected(t *testing.T) {
	b := newTestBalancer(t)
	for i := 0; i < 10; i++ {
		d := &Decision{Backend: "b1", Mode: "ai", PredictedLatency: float64(i)}
		b.logDecision(d, float64(i+1))
	}
	got := b.RecentDecisions(3)
	if len(got) != 3 {
		t.Fatalf("expected 3 decisions with limit=3, got %d", len(got))
	}
}

// ---- chooseRR ----

func TestChooseRoundRobinCyclesThroughBackends(t *testing.T) {
	b := newTestBalancer(t)
	b.AddBackend("b1", "http://localhost:9001")
	b.AddBackend("b2", "http://localhost:9002")
	b.SetMode("round-robin")

	seen := map[string]bool{}
	for i := 0; i < 4; i++ {
		be, _ := b.choose()
		if be != nil {
			seen[be.Name] = true
		}
	}
	if len(seen) < 2 {
		t.Fatalf("expected round-robin to hit both backends, only saw: %v", seen)
	}
}

// ---- ModeComparison ----

func TestModeComparison_EmptyInitially(t *testing.T) {
	b := newTestBalancer(t)
	stats := b.ModeComparison()
	if len(stats) != 0 {
		t.Fatalf("expected empty comparison, got %d modes", len(stats))
	}
}

func TestModeComparison_AfterDecisions(t *testing.T) {
	b := newTestBalancer(t)
	for i := 0; i < 5; i++ {
		d := &Decision{Backend: "b1", Mode: "ai", PredictedLatency: 10}
		b.logDecision(d, float64(10+i))
	}
	stats := b.ModeComparison()
	ai, ok := stats["ai"]
	if !ok {
		t.Fatal("expected ai mode in comparison")
	}
	if ai.Requests != 5 {
		t.Fatalf("expected 5 requests, got %d", ai.Requests)
	}
	if ai.MinLatencyMs <= 0 {
		t.Fatal("expected positive MinLatencyMs")
	}
}

// ---- clamp / percentile / sortFloat64s ----

func TestClamp(t *testing.T) {
	if got := clamp(5, 0, 10); got != 5 {
		t.Fatalf("clamp(5,0,10) = %.1f, want 5", got)
	}
	if got := clamp(-1, 0, 10); got != 0 {
		t.Fatalf("clamp(-1,0,10) = %.1f, want 0", got)
	}
	if got := clamp(15, 0, 10); got != 10 {
		t.Fatalf("clamp(15,0,10) = %.1f, want 10", got)
	}
}

func TestPercentile(t *testing.T) {
	data := []float64{1, 2, 3, 4, 5, 6, 7, 8, 9, 10}
	if p50 := percentile(data, 0.5); p50 < 5 || p50 > 6 {
		t.Fatalf("p50 out of expected range: %.2f", p50)
	}
	if p99 := percentile(data, 0.99); p99 < 9 {
		t.Fatalf("p99 too low: %.2f", p99)
	}
	if got := percentile([]float64{}, 0.5); got != 0 {
		t.Fatalf("empty percentile should return 0, got %.2f", got)
	}
}

func TestSortFloat64s(t *testing.T) {
	data := []float64{5, 3, 1, 4, 2}
	sortFloat64s(data)
	for i := 1; i < len(data); i++ {
		if data[i] < data[i-1] {
			t.Fatalf("not sorted at index %d: %.1f > %.1f", i, data[i-1], data[i])
		}
	}
}
