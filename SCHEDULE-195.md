# Meeting Log

**Project:** Maestro AI Load Balancer
**Team:** Team 24
**Semester:** Spring 2026

> **Time Commitment:** This is a 3-unit course. You should be working on this project **at least 6 hours per week** outside of meetings.

---

## Advisor Meetings

| Date | Duration | Format | Attendees | Summary | Action Items |
|------|----------|--------|-----------|---------|--------------|
| 2026-01-28 | 30 min | Remote | All | Demo the core logic of the load balance to the advisor | Demo core logic, gather feedbacks |
| 2026-03-05 | 30 min | Remote | All | Demo the intial app with drafted-up UI | Added UI, connect the load balance partially |

---

## Team Meetings

| Date | Duration | Format | Attendees | Summary | Action Items |
|------|----------|--------|-----------|---------|--------------|
| 2026-01-02 | 1 hr | Remote | All | Initial planning — divided responsibilities | Infra/ML logic: Zain and Jason, Data: Minston Kethya, API layer: Kethya, Frontend: Jason and Minston |
| 2026-01-06 | 1 hr | Remote | All | Go LB structure review, Docker Compose setup | Wire up backend metric endpoints |
| 2026-01-13 | 40 mins | Remote | All | Integrated metric polling into balancer | Start CSV logging for training data |
| 2026-01-21 | 51 mins | Remote | All | ML pipeline review, model weight format | Expose weights via API |
| 2026-02-10 | 32 mins | Remote | All | Frontend design, drafted up how the UI should look like| Build dashboard, routing log, backends pages on Zoom whiteboard|
| 2026-03-13 | 1 hr | Remote | All | WebSocket provider + live feed working | Fix hardcoded values, add model perf page |

---

## Meeting Notes

### 2026-01-28 - Advisor Meeting

**Attendees:** All members + Advisor

**Discussion:**
- Demoed the core Go load balancer logic — HTTP proxy routing with metric polling
- Showed ML latency prediction integrated into routing decisions
- Advisor reviewed the overall approach and gave feedback on the model integration

**Decisions:**
- Core architecture confirmed: Go for the load balancer, Next.js for the dashboard
- Feedback: continue iterating on the ML model and add a frontend for visibility

**Action Items:**
- [x] Set up GitHub repo with CI — Minston — 2026-02-03
- [x] Scaffold Go project with basic HTTP proxy — Jason — 2026-02-05
- [x] Research latency prediction approaches — Kethya — 2026-02-05
- [x] Create Docker Compose with 3 backend containers — Zain — 2026-02-05

---

### 2026-03-05 - Advisor Meeting

**Attendees:** All members + Advisor

**Discussion:**
- Demoed the initial frontend dashboard with drafted UI
- Load balancer is partially connected to the frontend — live metrics visible
- Advisor reviewed the UI and gave feedback on remaining integration gaps

**Decisions:**
- Continue polishing the dashboard and connecting remaining backend endpoints
- Prioritize getting real data flowing end-to-end before the next demo

**Action Items:**
- [x] Fix remaining hardcoded values in the UI — Minston — 2026-03-18
- [x] Fully connect load balancer WebSocket feed to dashboard — Jason — 2026-03-18

---

### 2026-02-10 - Team Meeting

**Attendees:** All members

**Discussion:**
- Frontend design session on Zoom whiteboard — sketched out all page layouts
- Planned pages: dashboard (metric cards), routing log (decision history), backends list
- Agreed on component breakdown and data flow from WebSocket to UI

**Decisions:**
- Use shadcn/ui + Recharts for fast UI development
- WebSocket feed (already in Go LB) will drive real-time updates on the dashboard

**Action Items:**
- [x] Build dashboard page with metric cards — Minston — 2026-03-04
- [x] Build routing log page with decision history — Minston — 2026-03-04
- [x] Add actual_latency_ms to Decision struct — Jason — 2026-03-04
- [x] Train baseline model on collected CSV data — Kethya — 2026-03-06

---

### 2026-03-13 - Team Meeting

**Attendees:** All members

**Discussion:**
- WebSocket provider and live feed are fully working — real-time data flowing to dashboard
- Dashboard is ~80% done; hardcoded values and missing columns still need fixing
- Model performance page needed before the next advisor demo
- Docs templates are empty — professors grade on them

**Decisions:**
- Priority: fix hardcoded values, add model perf page, fill docs
- Add connection status indicator for better UX during demos

**Action Items:**
- [x] Fix hardcoded backend filter and metric count — Minston — 2026-03-18
- [x] Add actual latency column to routing table — Minston — 2026-03-18
- [x] Build model performance visualization page — Minston — 2026-03-18
- [x] Fill README_195.md and SCHEDULE-195.md — All — 2026-03-18
- [ ] Record demo video — All — 2026-03-25

---
