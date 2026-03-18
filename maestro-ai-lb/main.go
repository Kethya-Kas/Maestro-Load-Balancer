package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	bal := NewBalancer()
	defer bal.Close()

	for name, addr := range map[string]string{
		"a": "http://localhost:9001",
		"b": "http://localhost:9002",
		"c": "http://localhost:9003",
	} {
		if err := bal.AddBackend(name, addr); err != nil {
			log.Fatalf("failed to register backend %s: %v", name, err)
		}
	}

	bal.StartMetricsSimulation()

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
	mux.HandleFunc("/ws", h.HandleWebSocket)

	// Everything else goes through the AI-routed reverse proxy.
	mux.Handle("/", bal)

	addr := ":8080"
	if a := os.Getenv("ADDR"); a != "" {
		addr = a
	}
	log.Printf("maestro load balancer listening on %s", addr)
	log.Fatal(http.ListenAndServe(addr, CORS(mux)))
}
