package main

import (
	"net/http/httptest"
	"os"
	"testing"
)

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
