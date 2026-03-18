# Meeting Log

**Project:** Maestro AI Load Balancer
**Team:** Team 24
**Semester:** Spring 2026

> **Time Commitment:** This is a 3-unit course. You should be working on this project **at least 6 hours per week** outside of meetings.

---

## Advisor Meetings

| Date | Duration | Format | Attendees | Summary | Action Items |
|------|----------|--------|-----------|---------|--------------|
| 2026-01-30 | 30 min | Remote | All | Kickoff — reviewed project scope and timeline | Finalize tech stack, set up repo |
| 2026-02-06 | 30 min | Remote | All | Reviewed Go LB prototype and Docker setup | Add metric collection endpoints |
| 2026-02-13 | 30 min | Remote | All | Demo'd metric polling and basic routing | Start ML model training pipeline |
| 2026-02-20 | 30 min | Remote | All | Reviewed ML model design (linear regression baseline) | Integrate model weights into Go LB |
| 2026-02-27 | 30 min | Remote | All | Demo'd predicted latency routing | Build frontend dashboard |
| 2026-03-06 | 30 min | Remote | All | Reviewed Next.js dashboard MVP | Add actual latency tracking, model perf page |
| 2026-03-13 | 30 min | Remote | All | Demo'd live dashboard with WebSocket | Polish UI, fill docs for grading |
| 2026-03-20 | 30 min | In-person | All | Mid-semester review | Prepare demo video |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |

---

## Team Meetings

| Date | Duration | Format | Attendees | Summary | Action Items |
|------|----------|--------|-----------|---------|--------------|
| 2026-01-28 | 1 hr | Remote | All | Initial planning — divided responsibilities | Minston: frontend, Jason: Go LB, Kethya: ML, Zain: Docker/infra |
| 2026-02-04 | 1 hr | Remote | All | Go LB structure review, Docker Compose setup | Wire up backend metric endpoints |
| 2026-02-11 | 1 hr | Remote | All | Integrated metric polling into balancer | Start CSV logging for training data |
| 2026-02-18 | 1 hr | Remote | All | ML pipeline review, model weight format | Expose weights via API |
| 2026-02-25 | 1 hr | Remote | All | Frontend scaffolding, shadcn/ui setup | Build dashboard, routing log, backends pages |
| 2026-03-04 | 1 hr | Remote | All | WebSocket provider + live feed working | Fix hardcoded values, add model perf page |
| 2026-03-11 | 1 hr | Remote | All | Code review — frontend polish PR | Add connection status, sidebar nav, docs |
| 2026-03-18 | 1 hr | Remote | All | Integration testing, demo prep | Record demo, final polish |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |
| | | In-person / Remote | | | |

---

## Meeting Notes

### 2026-01-30 - Advisor Meeting

**Attendees:** All members + Advisor

**Discussion:**
- Reviewed project proposal: AI-powered load balancer
- Discussed feasibility of real-time ML inference in Go
- Agreed on Docker-based backend simulation approach

**Decisions:**
- Go for the load balancer (performance), Next.js for the dashboard
- Start with linear regression model, iterate to more complex models if time allows

**Action Items:**
- [x] Set up GitHub repo with CI — Minston — 2026-02-03
- [x] Scaffold Go project with basic HTTP proxy — Jason — 2026-02-05
- [x] Research latency prediction approaches — Kethya — 2026-02-05
- [x] Create Docker Compose with 3 backend containers — Zain — 2026-02-05

---

### 2026-02-27 - Team Meeting

**Attendees:** All members

**Discussion:**
- Go LB is routing based on predicted latency
- Need frontend to visualize what's happening
- CSV pipeline is generating training data

**Decisions:**
- Use shadcn/ui + Recharts for fast UI development
- WebSocket for real-time updates (already in Go LB)

**Action Items:**
- [x] Build dashboard page with metric cards — Minston — 2026-03-04
- [x] Build routing log page with decision history — Minston — 2026-03-04
- [x] Add actual_latency_ms to Decision struct — Jason — 2026-03-04
- [x] Train baseline model on collected CSV data — Kethya — 2026-03-06

---

### 2026-03-11 - Team Meeting

**Attendees:** All members

**Discussion:**
- Dashboard is ~80% done, hardcoded values need fixing
- Model performance page needed for demo
- Docs templates are empty — professors grade on them

**Decisions:**
- Priority: fix hardcoded values, add model perf page, fill docs
- Connection status indicator for better UX during demos

**Action Items:**
- [x] Fix hardcoded backend filter and metric count — Minston — 2026-03-18
- [x] Add actual latency column to routing table — Minston — 2026-03-18
- [x] Build model performance visualization page — Minston — 2026-03-18
- [x] Fill README_195.md and SCHEDULE-195.md — All — 2026-03-18
- [ ] Record demo video — All — 2026-03-25

---
