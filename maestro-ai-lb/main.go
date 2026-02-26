package main

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"sync"
	"time"
)

// Backend represents a backend server
type Backend struct {
	Name string
	URL  *url.URL
}

// Metrics holds real-time metrics for a backend
type Metrics struct {
	CPU         float64 // 0.0 - 1.0
	QueueDepth  float64 // Number of requests in queue
	Memory      float64 // 0.0 - 1.0
	Storage     float64 // 0.0 - 1.0
	LastUpdated time.Time
}

// ModelPredictor simulates an XGBoost model
// In production, this would load a real trained model
type ModelPredictor struct {
	// In the future, this will hold the XGBoost model
	// model *leaves.Ensemble
}

// PredictLatency predicts the latency for given metrics
// This is a FAKE model - replace with real XGBoost later
func (mp *ModelPredictor) PredictLatency(cpu, queueDepth, memory, storage float64) float64 {
	base := 20.0
	cpuFactor := cpu * 200.0
	queueFactor := queueDepth * 10.0
	memoryFactor := memory * 50.0
	storageFactor := storage * 30.0
	predicted := base + cpuFactor + queueFactor + memoryFactor + storageFactor
	return predicted
}

// LoadBalancer manages backend selection using AI
type LoadBalancer struct {
	Backends  map[string]*Backend
	Metrics   map[string]*Metrics
	Model     *ModelPredictor
	mu        sync.RWMutex
	logFile   *os.File
	csvWriter *csv.Writer
}

// NewLoadBalancer creates a new AI-powered load balancer
func NewLoadBalancer() *LoadBalancer {
	lb := &LoadBalancer{
		Backends: make(map[string]*Backend),
		Metrics:  make(map[string]*Metrics),
		Model:    &ModelPredictor{},
	}

	// Initialize CSV logging
	var err error
	lb.logFile, err = os.Create("maestro_decisions.csv")
	if err != nil {
		log.Fatal("Failed to create log file:", err)
	}
	lb.csvWriter = csv.NewWriter(lb.logFile)

	// Write header
	lb.csvWriter.Write([]string{
		"timestamp",
		"backend",
		"cpu",
		"queue_depth",
		"memory",
		"storage",
		"predicted_latency",
	})
	lb.csvWriter.Flush()

	return lb
}

// AddBackend adds a backend server to the pool
func (lb *LoadBalancer) AddBackend(name, urlStr string) error {
	parsedURL, err := url.Parse(urlStr)
	if err != nil {
		return err
	}

	// lb.mu.Lock()
	// defer lb.mu.Unlock()

	lb.Backends[name] = &Backend{
		Name: name,
		URL:  parsedURL,
	}

	lb.Metrics[name] = &Metrics{
		CPU:         rand.Float64() * 0.5,
		QueueDepth:  0,
		Memory:      rand.Float64() * 0.5,
		Storage:     0.4,
		LastUpdated: time.Now(),
	}

	return nil
}

// ChooseBackend uses the AI model to select the best backend
func (lb *LoadBalancer) ChooseBackend() *Backend {
	lb.mu.RLock()
	defer lb.mu.RUnlock()

	var bestBackend *Backend
	bestScore := float64(999999)

	fmt.Println("\n[Router] Evaluating backends...")

	for name, backend := range lb.Backends {
		metrics := lb.Metrics[name]

		cpu := metrics.CPU
		queueDepth := metrics.QueueDepth
		memory := metrics.Memory
		storage := metrics.Storage

		predictedLatency := lb.Model.PredictLatency(cpu, queueDepth, memory, storage)

		fmt.Printf("[Router] Backend %s: CPU=%.1f%%, Queue=%.0f, Mem=%.1f%%, Storage=%.2f → Predicted Latency: %.2f ms\n",
			name, cpu*100, queueDepth, memory*100, storage, predictedLatency)

		if predictedLatency < bestScore {
			bestScore = predictedLatency
			bestBackend = backend
		}

		lb.csvWriter.Write([]string{
			fmt.Sprintf("%d", time.Now().Unix()),
			name,
			fmt.Sprintf("%.4f", cpu),
			fmt.Sprintf("%.0f", queueDepth),
			fmt.Sprintf("%.4f", memory),
			fmt.Sprintf("%.4f", storage),
			fmt.Sprintf("%.2f", predictedLatency),
		})
	}

	lb.csvWriter.Flush()

	if bestBackend != nil {
		fmt.Printf("[Routing] ✓ Forwarding request to %s (predicted: %.2f ms)\n", bestBackend.Name, bestScore)
	}

	return bestBackend
}

// UpdateMetrics simulates changing backend conditions
func (lb *LoadBalancer) UpdateMetrics(name string, cpu, queue, memory float64) {
	lb.mu.Lock()
	defer lb.mu.Unlock()

	if metrics, exists := lb.Metrics[name]; exists {
		metrics.CPU = cpu
		metrics.QueueDepth = queue
		metrics.Memory = memory
		metrics.LastUpdated = time.Now()
	}
}

// SimulateMetrics simulates realistic changing conditions
func (lb *LoadBalancer) SimulateMetrics() {
	ticker := time.NewTicker(5 * time.Second)
	go func() {
		for range ticker.C {
			lb.mu.Lock()
			for name, metrics := range lb.Metrics {
				metrics.CPU += (rand.Float64() - 0.5) * 0.1
				if metrics.CPU < 0.1 {
					metrics.CPU = 0.1
				}
				if metrics.CPU > 0.9 {
					metrics.CPU = 0.9
				}

				metrics.Memory += (rand.Float64() - 0.5) * 0.05
				if metrics.Memory < 0.2 {
					metrics.Memory = 0.2
				}
				if metrics.Memory > 0.8 {
					metrics.Memory = 0.8
				}

				metrics.QueueDepth = float64(rand.Intn(10))
				metrics.LastUpdated = time.Now()

				fmt.Printf("[Metrics] %s updated: CPU=%.1f%%, Queue=%.0f, Mem=%.1f%%\n",
					name, metrics.CPU*100, metrics.QueueDepth, metrics.Memory*100)
			}
			lb.mu.Unlock()
		}
	}()
}

// ServeHTTP handles incoming requests
func (lb *LoadBalancer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	backend := lb.ChooseBackend()
	if backend == nil {
		http.Error(w, "No backends available", http.StatusServiceUnavailable)
		return
	}

	lb.mu.Lock()
	lb.Metrics[backend.Name].QueueDepth++
	lb.mu.Unlock()

	proxy := httputil.NewSingleHostReverseProxy(backend.URL)

	startTime := time.Now()

	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		log.Printf("[Error] Backend %s failed: %v", backend.Name, err)
		http.Error(w, "Backend error", http.StatusBadGateway)
	}

	proxy.ServeHTTP(w, r)

	lb.mu.Lock()
	lb.Metrics[backend.Name].QueueDepth--
	if lb.Metrics[backend.Name].QueueDepth < 0 {
		lb.Metrics[backend.Name].QueueDepth = 0
	}
	lb.mu.Unlock()

	elapsed := time.Since(startTime)
	fmt.Printf("[Response] Backend %s responded in %v\n", backend.Name, elapsed)
}

// Close cleans up resources
func (lb *LoadBalancer) Close() {
	if lb.csvWriter != nil {
		lb.csvWriter.Flush()
	}
	if lb.logFile != nil {
		lb.logFile.Close()
	}
}

// GET /stats
func (lb *LoadBalancer) handleStats(w http.ResponseWriter, r *http.Request) {
	lb.mu.RLock()
	defer lb.mu.RUnlock()
	json.NewEncoder(w).Encode(lb.Metrics)
}

// GET /decisions (Reads the last few lines of your CSV or current state)
func (lb *LoadBalancer) handleDecisions(w http.ResponseWriter, r *http.Request) {
	// For now, we'll return a simple message or the current backend list
	w.Write([]byte("Recent AI decisions are logged to maestro_decisions.csv"))
}

// Backends CRUD (Create, Read, Update, Delete)
func (lb *LoadBalancer) handleBackends(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		// READ: List all backends
		lb.mu.RLock()
		json.NewEncoder(w).Encode(lb.Backends)
		lb.mu.RUnlock()

	case http.MethodPost:
		// CREATE: Add a new backend
		var b struct{ Name, URL string }
		if err := json.NewDecoder(r.Body).Decode(&b); err != nil {
			http.Error(w, "Invalid JSON", 400)
			return
		}
		lb.mu.Lock()
		lb.AddBackend(b.Name, b.URL)
		lb.mu.Unlock()
		w.WriteHeader(http.StatusCreated)

	case http.MethodPut:
		// UPDATE: Update an existing backend's information
		var b struct{ Name, URL string }
		if err := json.NewDecoder(r.Body).Decode(&b); err != nil {
			http.Error(w, "Invalid JSON", 400)
			return
		}
		lb.mu.Lock()
		if _, exists := lb.Backends[b.Name]; exists {
			lb.AddBackend(b.Name, b.URL) // Overwrites existing entry
			w.Write([]byte("Backend updated successfully"))
		} else {
			http.Error(w, "Backend not found", 404)
		}
		lb.mu.Unlock()

	case http.MethodDelete:
		// DELETE: Remove a backend via query param (e.g., /backends?name=a)
		name := r.URL.Query().Get("name")
		lb.mu.Lock()
		if _, exists := lb.Backends[name]; exists {
			delete(lb.Backends, name)
			delete(lb.Metrics, name)
			fmt.Printf("[Admin] 🗑️ Backend %s removed via API\n", name)
			w.WriteHeader(http.StatusNoContent)
		} else {
			http.Error(w, "Backend not found", 404)
		}
		lb.mu.Unlock()

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// GET /model/weights
func (lb *LoadBalancer) handleWeights(w http.ResponseWriter, r *http.Request) {
	// Currently, your model is fake, so we return dummy weights
	weights := map[string]float64{"cpu": 200.0, "queue": 10.0, "mem": 50.0, "storage": 30.0}
	json.NewEncoder(w).Encode(weights)
}

func main() {
	fmt.Println("=== Maestro AI Load Balancer ===")
	fmt.Println("Using XGBoost Model for Intelligent Routing\n")

	lb := NewLoadBalancer()
	defer lb.Close()

	backends := map[string]string{
		"a": "http://localhost:9001",
		"b": "http://localhost:9002",
		"c": "http://localhost:9003",
	}

	fmt.Println("Backends:")
	for name, url := range backends {
		err := lb.AddBackend(name, url)
		if err != nil {
			log.Fatal(err)
		}
		fmt.Printf("  %s → %s\n", name, url)
	}

	fmt.Println("\nStarting metrics simulation...")
	lb.SimulateMetrics()

	// 1. Create the API Multiplexer (The Router for Management)
	apiMux := http.NewServeMux()
	apiMux.HandleFunc("/stats", lb.handleStats)
	apiMux.HandleFunc("/decisions", lb.handleDecisions)
	apiMux.HandleFunc("/backends", lb.handleBackends)
	apiMux.HandleFunc("/model/weights", lb.handleWeights)

	// 2. Start the Management API in the background (Port 8081)
	go func() {
		fmt.Println("🛠️  Management API starting on :8081...")
		if err := http.ListenAndServe(":8081", apiMux); err != nil {
			log.Fatalf("Management API failed: %s", err)
		}
	}()

	fmt.Println("\n🚀 Starting Maestro AI Load Balancer on :8080...")
	fmt.Println("Send requests to: http://localhost:8080/")
	fmt.Println("Logs: maestro_decisions.csv\n")

	log.Fatal(http.ListenAndServe(":8080", lb))
}
