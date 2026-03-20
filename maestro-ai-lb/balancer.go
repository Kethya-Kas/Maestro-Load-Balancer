package main

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"
)

const maxDecisionHistory = 500

type Backend struct {
	Name       string   `json:"name"`
	URL        *url.URL `json:"-"`
	Addr       string   `json:"url"`
	MetricsURL string   `json:"metricsUrl"`
}

type BackendMetrics struct {
	CPU              float64   `json:"cpu"`
	QueueDepth       float64   `json:"queueDepth"`
	Memory           float64   `json:"memory"`
	Storage          float64   `json:"storage"`
	PredictedLatency float64   `json:"predictedLatency"`
	LastUpdated      time.Time `json:"lastUpdated"`
}

type Decision struct {
	Timestamp        int64   `json:"timestamp"`
	Backend          string  `json:"backend"`
	CPU              float64 `json:"cpu"`
	QueueDepth       float64 `json:"queueDepth"`
	Memory           float64 `json:"memory"`
	Storage          float64 `json:"storage"`
	PredictedLatency float64 `json:"predictedLatency"`
	ActualLatencyMs  float64 `json:"actualLatencyMs"`
	Mode             string  `json:"mode"`
}

type Weights struct {
	Base          float64 `json:"base"`
	CPUFactor     float64 `json:"cpuFactor"`
	QueueFactor   float64 `json:"queueFactor"`
	MemoryFactor  float64 `json:"memoryFactor"`
	StorageFactor float64 `json:"storageFactor"`
}

// ModeStats holds aggregate performance metrics for a single routing mode.
type ModeStats struct {
	Requests       int64   `json:"requests"`
	AvgLatencyMs   float64 `json:"avgLatencyMs"`
	P50LatencyMs   float64 `json:"p50LatencyMs"`
	P95LatencyMs   float64 `json:"p95LatencyMs"`
	P99LatencyMs   float64 `json:"p99LatencyMs"`
	MinLatencyMs   float64 `json:"minLatencyMs"`
	MaxLatencyMs   float64 `json:"maxLatencyMs"`
	AvgPredErrorMs float64 `json:"avgPredErrorMs"`
}

type BackendView struct {
	Name    string         `json:"name"`
	URL     string         `json:"url"`
	Metrics BackendMetrics `json:"metrics"`
}

var DefaultWeights = Weights{
	Base:          20,
	CPUFactor:     200,
	QueueFactor:   10,
	MemoryFactor:  50,
	StorageFactor: 30,
}

// modeAccum stores all latencies and prediction errors per mode,
// so stats survive when the decision ring buffer rolls over.
type modeAccum struct {
	latencies  []float64
	predErrs   []float64
}

type Balancer struct {
	mu          sync.RWMutex
	backends    map[string]*Backend
	backendKeys []string // ordered list for stable round-robin
	metrics     map[string]*BackendMetrics
	weights     Weights
	decisions   []Decision
	modeStats   map[string]*modeAccum // cumulative per-mode latencies
	requests    atomic.Int64
	rrIndex     atomic.Int64
	mode        string // "round-robin" | "ai"
	sidecarURL  string

	csvFile   *os.File
	csvWriter *csv.Writer
}

func NewBalancer() *Balancer {
	sidecarURL := os.Getenv("SIDECAR_URL")
	if sidecarURL == "" {
		sidecarURL = "http://localhost:8090"
	}

	b := &Balancer{
		backends:   make(map[string]*Backend),
		metrics:    make(map[string]*BackendMetrics),
		weights:    DefaultWeights,
		decisions:  make([]Decision, 0, maxDecisionHistory),
		modeStats:  make(map[string]*modeAccum),
		mode:       "round-robin",
		sidecarURL: sidecarURL,
	}

	csvPath := os.Getenv("CSV_PATH")
	if csvPath == "" {
		csvPath = "maestro_decisions.csv"
	}
	// Ensure parent directory exists
	if dir := filepath.Dir(csvPath); dir != "." {
		os.MkdirAll(dir, 0o755)
	}
	f, err := os.Create(csvPath)
	if err != nil {
		log.Printf("csv log disabled: %v", err)
		return b
	}
	b.csvFile = f
	b.csvWriter = csv.NewWriter(f)
	b.csvWriter.Write([]string{
		"timestamp", "backend", "cpu", "queue_depth",
		"memory", "storage", "predicted_latency", "actual_latency_ms", "mode",
	})
	b.csvWriter.Flush()

	return b
}

func (b *Balancer) scoreBackend(cpu, queue, mem, stor float64) float64 {
	w := b.weights
	return w.Base + cpu*w.CPUFactor + queue*w.QueueFactor + mem*w.MemoryFactor + stor*w.StorageFactor
}

// predictLatency returns the predicted latency via ONNX → HTTP sidecar → local scoring (in that order).
func (b *Balancer) predictLatency(m *BackendMetrics) float64 {
	// Phase B: native ONNX (compiled with -tags onnx and USE_ONNX=true)
	if useONNX() {
		if lat, err := predictONNX(m.CPU, m.QueueDepth, m.Memory, m.Storage); err == nil {
			return lat
		}
	}

	// Phase A: HTTP sidecar
	type predictReq struct {
		CPU        float64 `json:"cpu"`
		QueueDepth float64 `json:"queue_depth"`
		Memory     float64 `json:"memory"`
		Storage    float64 `json:"storage"`
	}
	body, _ := json.Marshal(predictReq{m.CPU, m.QueueDepth, m.Memory, m.Storage})
	client := &http.Client{Timeout: 50 * time.Millisecond}
	resp, err := client.Post(b.sidecarURL+"/predict", "application/json", bytes.NewReader(body))
	if err == nil {
		defer resp.Body.Close()
		var result struct {
			PredictedLatency float64 `json:"predicted_latency"`
		}
		if json.NewDecoder(resp.Body).Decode(&result) == nil {
			return result.PredictedLatency
		}
	}

	// Fallback: local linear scoring
	return b.scoreBackend(m.CPU, m.QueueDepth, m.Memory, m.Storage)
}

func (b *Balancer) AddBackend(name, rawURL string) error {
	u, err := url.Parse(rawURL)
	if err != nil {
		return fmt.Errorf("bad url %q: %w", rawURL, err)
	}
	metricsURL := rawURL + "/sys-metrics"

	b.mu.Lock()
	defer b.mu.Unlock()

	b.backends[name] = &Backend{Name: name, URL: u, Addr: rawURL, MetricsURL: metricsURL}
	b.metrics[name] = &BackendMetrics{LastUpdated: time.Now()}
	b.backendKeys = append(b.backendKeys, name)
	log.Printf("added backend %s -> %s (metrics: %s)", name, rawURL, metricsURL)
	return nil
}

func (b *Balancer) RemoveBackend(name string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()

	if _, ok := b.backends[name]; !ok {
		return false
	}
	delete(b.backends, name)
	delete(b.metrics, name)
	for i, k := range b.backendKeys {
		if k == name {
			b.backendKeys = append(b.backendKeys[:i], b.backendKeys[i+1:]...)
			break
		}
	}
	log.Printf("removed backend %s", name)
	return true
}

// chooseRR selects the next backend in deterministic round-robin order.
func (b *Balancer) chooseRR() (*Backend, *BackendMetrics) {
	b.mu.RLock()
	defer b.mu.RUnlock()

	n := int64(len(b.backendKeys))
	if n == 0 {
		return nil, nil
	}
	idx := b.rrIndex.Add(1) % n
	name := b.backendKeys[idx]
	m := *b.metrics[name]
	m.PredictedLatency = b.scoreBackend(m.CPU, m.QueueDepth, m.Memory, m.Storage)
	return b.backends[name], &m
}

// chooseAI picks the backend with the lowest predicted latency.
// Takes a metrics snapshot before releasing the lock to avoid holding it
// across potentially slow sidecar HTTP calls.
func (b *Balancer) chooseAI() (*Backend, *BackendMetrics) {
	b.mu.RLock()
	type snap struct {
		be *Backend
		m  BackendMetrics
	}
	snaps := make([]snap, 0, len(b.backends))
	for name, be := range b.backends {
		snaps = append(snaps, snap{be, *b.metrics[name]})
	}
	b.mu.RUnlock()

	if len(snaps) == 0 {
		return nil, nil
	}

	var best *Backend
	var bestMetrics *BackendMetrics
	bestLatency := math.MaxFloat64
	for i := range snaps {
		lat := b.predictLatency(&snaps[i].m)
		snaps[i].m.PredictedLatency = lat
		if lat < bestLatency {
			bestLatency = lat
			best = snaps[i].be
			bestMetrics = &snaps[i].m
		}
	}
	return best, bestMetrics
}

// choose selects a backend per the current mode and returns a partial Decision
// (ActualLatencyMs is zero; call logDecision after the proxied request completes).
func (b *Balancer) choose() (*Backend, *Decision) {
	b.mu.RLock()
	currentMode := b.mode
	b.mu.RUnlock()

	var be *Backend
	var m *BackendMetrics
	switch currentMode {
	case "ai":
		be, m = b.chooseAI()
	default:
		be, m = b.chooseRR()
	}
	if be == nil {
		return nil, nil
	}

	b.requests.Add(1)
	return be, &Decision{
		Timestamp:        time.Now().Unix(),
		Backend:          be.Name,
		CPU:              m.CPU,
		QueueDepth:       m.QueueDepth,
		Memory:           m.Memory,
		Storage:          m.Storage,
		PredictedLatency: m.PredictedLatency,
		Mode:             currentMode,
	}
}

// logDecision records the completed decision with real latency to history and CSV.
func (b *Balancer) logDecision(d *Decision, actualLatencyMs float64) {
	d.ActualLatencyMs = actualLatencyMs
	b.mu.Lock()
	b.decisions = append(b.decisions, *d)
	if len(b.decisions) > maxDecisionHistory {
		b.decisions = b.decisions[len(b.decisions)-maxDecisionHistory:]
	}

	// Accumulate into persistent per-mode stats.
	if d.ActualLatencyMs > 0 {
		acc := b.modeStats[d.Mode]
		if acc == nil {
			acc = &modeAccum{}
			b.modeStats[d.Mode] = acc
		}
		acc.latencies = append(acc.latencies, d.ActualLatencyMs)
		acc.predErrs = append(acc.predErrs, math.Abs(d.PredictedLatency-d.ActualLatencyMs))
	}
	if b.csvWriter != nil {
		b.csvWriter.Write([]string{
			fmt.Sprintf("%d", d.Timestamp),
			d.Backend,
			fmt.Sprintf("%.4f", d.CPU),
			fmt.Sprintf("%.0f", d.QueueDepth),
			fmt.Sprintf("%.4f", d.Memory),
			fmt.Sprintf("%.4f", d.Storage),
			fmt.Sprintf("%.2f", d.PredictedLatency),
			fmt.Sprintf("%.2f", d.ActualLatencyMs),
			d.Mode,
		})
		b.csvWriter.Flush()
	}
	b.mu.Unlock()
}

func (b *Balancer) ListBackends() []BackendView {
	b.mu.RLock()
	defer b.mu.RUnlock()

	out := make([]BackendView, 0, len(b.backends))
	for name, be := range b.backends {
		m := *b.metrics[name]
		m.PredictedLatency = b.scoreBackend(m.CPU, m.QueueDepth, m.Memory, m.Storage)
		out = append(out, BackendView{Name: be.Name, URL: be.Addr, Metrics: m})
	}
	return out
}

func (b *Balancer) RecentDecisions(limit int) []Decision {
	b.mu.RLock()
	defer b.mu.RUnlock()

	n := len(b.decisions)
	if limit <= 0 || limit > n {
		limit = n
	}

	out := make([]Decision, limit)
	for i := 0; i < limit; i++ {
		out[i] = b.decisions[n-1-i]
	}
	return out
}

func (b *Balancer) TotalRequests() int64 {
	return b.requests.Load()
}

func (b *Balancer) GetWeights() Weights {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return b.weights
}

func (b *Balancer) SetWeights(w Weights) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.weights = w
	log.Printf("weights updated: base=%.0f cpu=%.0f queue=%.0f mem=%.0f stor=%.0f",
		w.Base, w.CPUFactor, w.QueueFactor, w.MemoryFactor, w.StorageFactor)
}

func (b *Balancer) GetMode() string {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return b.mode
}

func (b *Balancer) SetMode(mode string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.mode = mode
	log.Printf("balancer mode switched to: %s", mode)
}

func (b *Balancer) StartMetricsPoller() {
	go func() {
		tick := time.NewTicker(3 * time.Second)
		defer tick.Stop()
		for range tick.C {
			b.mu.RLock()
			snapshot := make(map[string]string, len(b.backends))
			for name, be := range b.backends {
				snapshot[name] = be.MetricsURL
			}
			b.mu.RUnlock()
			for name, metricsURL := range snapshot {
				go b.pollBackendMetrics(name, metricsURL)
			}
		}
	}()
}

func (b *Balancer) pollBackendMetrics(name, metricsURL string) {
	client := &http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get(metricsURL)
	if err != nil {
		log.Printf("metrics poll failed for %s: %v", name, err)
		return
	}
	defer resp.Body.Close()

	var raw struct {
		CPU        float64 `json:"cpu"`
		Memory     float64 `json:"memory"`
		QueueDepth float64 `json:"queue_depth"`
		Storage    float64 `json:"storage"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		log.Printf("metrics decode failed for %s: %v", name, err)
		return
	}

	b.mu.Lock()
	if m, ok := b.metrics[name]; ok {
		m.CPU = raw.CPU
		m.Memory = raw.Memory
		m.QueueDepth = raw.QueueDepth
		m.Storage = raw.Storage
		m.LastUpdated = time.Now()
	}
	b.mu.Unlock()
}

// ServeHTTP is the reverse proxy handler for non-API traffic.
func (b *Balancer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	backend, decision := b.choose()
	if backend == nil {
		http.Error(w, "no backends available", http.StatusServiceUnavailable)
		return
	}

	b.mu.Lock()
	b.metrics[backend.Name].QueueDepth++
	b.mu.Unlock()

	proxy := httputil.NewSingleHostReverseProxy(backend.URL)
	proxy.ErrorHandler = func(rw http.ResponseWriter, req *http.Request, err error) {
		log.Printf("backend %s: %v", backend.Name, err)
		http.Error(rw, "backend unavailable", http.StatusBadGateway)
	}

	start := time.Now()
	proxy.ServeHTTP(w, r)
	elapsed := time.Since(start)

	b.mu.Lock()
	if m := b.metrics[backend.Name]; m != nil {
		m.QueueDepth = math.Max(0, m.QueueDepth-1)
	}
	b.mu.Unlock()

	actualMs := float64(elapsed.Milliseconds())
	if decision != nil {
		b.logDecision(decision, actualMs)
	}
	log.Printf("%s %s -> %s (%.1fms, mode=%s)", r.Method, r.URL.Path, backend.Name, actualMs, decision.Mode)
}

func (b *Balancer) Close() {
	if b.csvWriter != nil {
		b.csvWriter.Flush()
	}
	if b.csvFile != nil {
		b.csvFile.Close()
	}
}

func clamp(v, lo, hi float64) float64 {
	return math.Max(lo, math.Min(hi, v))
}

// ModeComparison returns aggregate stats keyed by mode ("round-robin" / "ai")
// computed from the cumulative per-mode accumulators (not the capped decision ring buffer).
func (b *Balancer) ModeComparison() map[string]ModeStats {
	b.mu.RLock()
	// Snapshot the accumulator slices under the lock.
	snap := make(map[string]*modeAccum, len(b.modeStats))
	for mode, acc := range b.modeStats {
		cp := &modeAccum{
			latencies: make([]float64, len(acc.latencies)),
			predErrs:  make([]float64, len(acc.predErrs)),
		}
		copy(cp.latencies, acc.latencies)
		copy(cp.predErrs, acc.predErrs)
		snap[mode] = cp
	}
	b.mu.RUnlock()

	out := make(map[string]ModeStats, len(snap))
	for mode, acc := range snap {
		n := len(acc.latencies)
		if n == 0 {
			continue
		}
		sorted := make([]float64, n)
		copy(sorted, acc.latencies)
		sortFloat64s(sorted)

		var sum float64
		for _, v := range sorted {
			sum += v
		}
		var errSum float64
		for _, v := range acc.predErrs {
			errSum += v
		}

		out[mode] = ModeStats{
			Requests:       int64(n),
			AvgLatencyMs:   sum / float64(n),
			P50LatencyMs:   percentile(sorted, 0.50),
			P95LatencyMs:   percentile(sorted, 0.95),
			P99LatencyMs:   percentile(sorted, 0.99),
			MinLatencyMs:   sorted[0],
			MaxLatencyMs:   sorted[n-1],
			AvgPredErrorMs: errSum / float64(n),
		}
	}
	return out
}

func percentile(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	idx := p * float64(len(sorted)-1)
	lo := int(idx)
	hi := lo + 1
	if hi >= len(sorted) {
		return sorted[lo]
	}
	frac := idx - float64(lo)
	return sorted[lo]*(1-frac) + sorted[hi]*frac
}

func sortFloat64s(a []float64) {
	// Simple insertion sort; decision history capped at 500.
	for i := 1; i < len(a); i++ {
		key := a[i]
		j := i - 1
		for j >= 0 && a[j] > key {
			a[j+1] = a[j]
			j--
		}
		a[j+1] = key
	}
}
