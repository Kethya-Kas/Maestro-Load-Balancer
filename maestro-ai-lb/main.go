package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

func main() {
	bal := NewBalancer()
	defer bal.Close()

	// Support BACKENDS env var: "name1=url1,name2=url2,..."
	// Falls back to hard-coded localhost addresses for local dev.
	backendsEnv := os.Getenv("BACKENDS")
	if backendsEnv != "" {
		for _, entry := range strings.Split(backendsEnv, ",") {
			parts := strings.SplitN(strings.TrimSpace(entry), "=", 2)
			if len(parts) != 2 {
				log.Fatalf("invalid BACKENDS entry %q (want name=url)", entry)
			}
			if err := bal.AddBackend(parts[0], parts[1]); err != nil {
				log.Fatalf("failed to register backend %s: %v", parts[0], err)
			}
		}
	} else {
		for name, addr := range map[string]string{
			"backend1": "http://localhost:9001",
			"backend2": "http://localhost:9002",
			"backend3": "http://localhost:9003",
		} {
			if err := bal.AddBackend(name, addr); err != nil {
				log.Fatalf("failed to register backend %s: %v", name, err)
			}
		}
	}

	bal.StartMetricsPoller()

	hub := NewHub()
	h := NewHandlers(bal, hub)

	// Broadcast live state to every connected WebSocket client.
	go func() {
		tick := time.NewTicker(1500 * time.Millisecond)
		defer tick.Stop()
		for range tick.C {
			msg := StateMessage{
				Backends:        bal.ListBackends(),
				RecentDecisions: bal.RecentDecisions(30),
				TotalRequests:   bal.TotalRequests(),
				Weights:         bal.GetWeights(),
				Mode:            bal.GetMode(),
				ModeComparison:  bal.ModeComparison(),
			}
			data, err := json.Marshal(msg)
			if err != nil {
				continue
			}
			hub.Broadcast(data)
		}
	}()

	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/backends", h.ListBackends)
	mux.HandleFunc("POST /api/backends", h.AddBackend)
	mux.HandleFunc("DELETE /api/backends/{name}", h.RemoveBackend)
	mux.HandleFunc("GET /api/decisions", h.ListDecisions)
	mux.HandleFunc("GET /api/stats", h.GetStats)
	mux.HandleFunc("GET /api/model/weights", h.GetWeights)
	mux.HandleFunc("PUT /api/model/weights", h.UpdateWeights)
	mux.HandleFunc("GET /api/mode", h.GetMode)
	mux.HandleFunc("PUT /api/mode", h.SetMode)
	mux.HandleFunc("GET /api/mode-comparison", h.GetModeComparison)
	mux.HandleFunc("/ws", h.HandleWebSocket)

	// Everything else goes through the AI-routed reverse proxy.
	mux.Handle("/", bal)

	addr := ":8080"
	if a := os.Getenv("ADDR"); a != "" {
		addr = a
	}
	log.Printf("maestro load balancer listening on %s", addr)
	log.Fatal(http.ListenAndServe(addr, CORS(mux)))

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
    w.WriteHeader(http.StatusOK)
    w.Write([]byte("OK"))
})
}
