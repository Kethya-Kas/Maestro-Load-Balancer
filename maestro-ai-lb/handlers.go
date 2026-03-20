package main

import (
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// StateMessage is the payload sent to WebSocket clients on each tick.
type StateMessage struct {
	Backends        []BackendView        `json:"backends"`
	RecentDecisions []Decision           `json:"recentDecisions"`
	TotalRequests   int64                `json:"totalRequests"`
	Weights         Weights              `json:"weights"`
	Mode            string               `json:"mode"`
	ModeComparison  map[string]ModeStats `json:"modeComparison"`
}

// --- WebSocket hub ---

type Hub struct {
	mu      sync.Mutex
	clients map[*websocket.Conn]struct{}
}

func NewHub() *Hub {
	return &Hub{clients: make(map[*websocket.Conn]struct{})}
}

func (h *Hub) Add(c *websocket.Conn) {
	h.mu.Lock()
	h.clients[c] = struct{}{}
	h.mu.Unlock()
}

func (h *Hub) Remove(c *websocket.Conn) {
	h.mu.Lock()
	delete(h.clients, c)
	h.mu.Unlock()
}

func (h *Hub) Broadcast(data []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()

	for c := range h.clients {
		c.SetWriteDeadline(time.Now().Add(5 * time.Second))
		if err := c.WriteMessage(websocket.TextMessage, data); err != nil {
			c.Close()
			delete(h.clients, c)
		}
	}
}

func (h *Hub) Count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.clients)
}

// --- HTTP handlers ---

type Handlers struct {
	bal      *Balancer
	hub      *Hub
	upgrader websocket.Upgrader
}

func NewHandlers(bal *Balancer, hub *Hub) *Handlers {
	return &Handlers{
		bal: bal,
		hub: hub,
		upgrader: websocket.Upgrader{
			CheckOrigin: func(r *http.Request) bool { return true },
		},
	}
}

func (h *Handlers) ListBackends(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, h.bal.ListBackends())
}

func (h *Handlers) AddBackend(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
		URL  string `json:"url"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	if body.Name == "" || body.URL == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "name and url are required"})
		return
	}
	if err := h.bal.AddBackend(body.Name, body.URL); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"status": "added", "name": body.Name})
}

func (h *Handlers) RemoveBackend(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if name == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing backend name"})
		return
	}
	if !h.bal.RemoveBackend(name) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "removed", "name": name})
}

func (h *Handlers) ListDecisions(w http.ResponseWriter, r *http.Request) {
	limit := 200
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			limit = n
		}
	}
	writeJSON(w, http.StatusOK, h.bal.RecentDecisions(limit))
}

func (h *Handlers) GetStats(w http.ResponseWriter, r *http.Request) {
	backends := h.bal.ListBackends()
	var avgLatency float64
	for _, b := range backends {
		avgLatency += b.Metrics.PredictedLatency
	}
	if len(backends) > 0 {
		avgLatency /= float64(len(backends))
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"totalRequests": h.bal.TotalRequests(),
		"backendCount":  len(backends),
		"avgLatency":    avgLatency,
		"wsClients":     h.hub.Count(),
	})
}

func (h *Handlers) GetWeights(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, h.bal.GetWeights())
}

func (h *Handlers) UpdateWeights(w http.ResponseWriter, r *http.Request) {
	var incoming Weights
	if err := json.NewDecoder(r.Body).Decode(&incoming); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	h.bal.SetWeights(incoming)
	writeJSON(w, http.StatusOK, h.bal.GetWeights())
}

func (h *Handlers) GetMode(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"mode": h.bal.GetMode()})
}

func (h *Handlers) GetModeComparison(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, h.bal.ModeComparison())
}

func (h *Handlers) SetMode(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Mode string `json:"mode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	if body.Mode != "round-robin" && body.Mode != "ai" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "mode must be 'round-robin' or 'ai'"})
		return
	}
	h.bal.SetMode(body.Mode)
	writeJSON(w, http.StatusOK, map[string]string{"mode": body.Mode})
}

func (h *Handlers) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := h.upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("ws upgrade: %v", err)
		return
	}
	h.hub.Add(conn)
	log.Printf("ws: client connected (%d active)", h.hub.Count())

	defer func() {
		h.hub.Remove(conn)
		conn.Close()
		log.Printf("ws: client disconnected (%d active)", h.hub.Count())
	}()

	// Block on reads so we detect when the client drops.
	for {
		if _, _, err := conn.ReadMessage(); err != nil {
			break
		}
	}
}

// --- Middleware ---

func CORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
