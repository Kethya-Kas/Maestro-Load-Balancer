# syntax=docker/dockerfile:1
# ── Go balancer ──────────────────────────────────────────────────────────────
FROM golang:1.22-alpine AS builder

WORKDIR /app
COPY go.mod go.sum* ./
RUN go mod download

COPY *.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -o maestro .

# ── Minimal runtime image ────────────────────────────────────────────────────
FROM alpine:3.19
WORKDIR /app
COPY --from=builder /app/maestro .

EXPOSE 8080
CMD ["./maestro"]
