package main

import (
	"encoding/csv"
	"fmt"
	"log"
	"math"
	"math/rand"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

const maxDecisionHistory = 500

type Backend struct {
	Name string   `json:"name"`
	URL  *url.URL `json:"-"`
	Addr string   `json:"url"`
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
	ActualLatencyMs  float64 `json:"actualLatencyMs"` // set after request completes (0 = not yet)
}

type Weights struct {
	Base          float64 `json:"base"`
	CPUFactor     float64 `json:"cpuFactor"`
	QueueFactor   float64 `json:"queueFactor"`
	MemoryFactor  float64 `json:"memoryFactor"`
	StorageFactor float64 `json:"storageFactor"`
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

type Balancer struct {
	mu        sync.RWMutex
	backends  map[string]*Backend
	metrics   map[string]*BackendMetrics
	weights   Weights
	decisions []Decision
	requests  atomic.Int64

	csvFile   *os.File
	csvWriter *csv.Writer
}

func NewBalancer() *Balancer {
	b := &Balancer{
		backends:  make(map[string]*Backend),
		metrics:   make(map[string]*BackendMetrics),
		weights:   DefaultWeights,
		decisions: make([]Decision, 0, maxDecisionHistory),
	}

	f, err := os.Create("maestro_decisions.csv")
	if err != nil {
		log.Printf("csv log disabled: %v", err)
		return b
	}
	b.csvFile = f
	b.csvWriter = csv.NewWriter(f)
	b.csvWriter.Write([]string{
		"timestamp", "backend", "cpu", "queue_depth",
		"memory", "storage", "predicted_latency", "actual_latency_ms",
	})
	b.csvWriter.Flush()

	return b
}

func (b *Balancer) predict(cpu, queue, mem, stor float64) float64 {
	w := b.weights
	return w.Base + cpu*w.CPUFactor + queue*w.QueueFactor + mem*w.MemoryFactor + stor*w.StorageFactor
}

func (b *Balancer) AddBackend(name, rawURL string) error {
	u, err := url.Parse(rawURL)
	if err != nil {
		return fmt.Errorf("bad url %q: %w", rawURL, err)
	}

	b.mu.Lock()
	defer b.mu.Unlock()

	b.backends[name] = &Backend{Name: name, URL: u, Addr: rawURL}
	b.metrics[name] = &BackendMetrics{
		CPU:         rand.Float64()*0.3 + 0.1,
		Memory:      rand.Float64()*0.3 + 0.2,
		Storage:     0.4,
		LastUpdated: time.Now(),
	}
	log.Printf("added backend %s -> %s", name, rawURL)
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
	log.Printf("removed backend %s", name)
	return true
}

func (b *Balancer) choose() *Backend {
	b.mu.Lock()
	defer b.mu.Unlock()

	if len(b.backends) == 0 {
		return nil
	}

	var best *Backend
	bestLatency := math.MaxFloat64

	for name, be := range b.backends {
		m := b.metrics[name]
		lat := b.predict(m.CPU, m.QueueDepth, m.Memory, m.Storage)
		m.PredictedLatency = lat

		if lat < bestLatency {
			bestLatency = lat
			best = be
		}
	}

	if best == nil {
		return nil
	}

	m := b.metrics[best.Name]
	d := Decision{
		Timestamp:        time.Now().Unix(),
		Backend:          best.Name,
		CPU:              m.CPU,
		QueueDepth:       m.QueueDepth,
		Memory:           m.Memory,
		Storage:          m.Storage,
		PredictedLatency: bestLatency,
	}
	b.decisions = append(b.decisions, d)
	if len(b.decisions) > maxDecisionHistory {
		b.decisions = b.decisions[len(b.decisions)-maxDecisionHistory:]
	}
	b.requests.Add(1)
	// CSV row written in ServeHTTP after we have actual_latency_ms
	return best
}

func (b *Balancer) ListBackends() []BackendView {
	b.mu.RLock()
	defer b.mu.RUnlock()

	out := make([]BackendView, 0, len(b.backends))
	for name, be := range b.backends {
		m := *b.metrics[name]
		m.PredictedLatency = b.predict(m.CPU, m.QueueDepth, m.Memory, m.Storage)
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

func (b *Balancer) StartMetricsSimulation() {
	go func() {
		tick := time.NewTicker(5 * time.Second)
		defer tick.Stop()
		for range tick.C {
			b.mu.Lock()
			for _, m := range b.metrics {
				m.CPU = clamp(m.CPU+(rand.Float64()-0.5)*0.1, 0.05, 0.95)
				m.Memory = clamp(m.Memory+(rand.Float64()-0.5)*0.05, 0.1, 0.85)
				m.QueueDepth = float64(rand.Intn(10))
				m.LastUpdated = time.Now()
			}
			b.mu.Unlock()
		}
	}()
}

// ServeHTTP is the reverse proxy handler for non-API traffic.
func (b *Balancer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	backend := b.choose()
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
	actualMs := time.Since(start).Seconds() * 1000

	b.mu.Lock()
	if m := b.metrics[backend.Name]; m != nil {
		m.QueueDepth = math.Max(0, m.QueueDepth-1)
	}
	// Update last decision with actual latency and write CSV row
	if n := len(b.decisions); n > 0 {
		b.decisions[n-1].ActualLatencyMs = actualMs
		if b.csvWriter != nil {
			d := &b.decisions[n-1]
			b.csvWriter.Write([]string{
				fmt.Sprintf("%d", d.Timestamp),
				d.Backend,
				fmt.Sprintf("%.4f", d.CPU),
				fmt.Sprintf("%.0f", d.QueueDepth),
				fmt.Sprintf("%.4f", d.Memory),
				fmt.Sprintf("%.4f", d.Storage),
				fmt.Sprintf("%.2f", d.PredictedLatency),
				fmt.Sprintf("%.2f", d.ActualLatencyMs),
			})
			b.csvWriter.Flush()
		}
	}
	b.mu.Unlock()

	log.Printf("%s %s -> %s (%v)", r.Method, r.URL.Path, backend.Name, time.Since(start))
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
