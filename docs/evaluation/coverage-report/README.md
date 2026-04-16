## Coverage Report Guide

This directory documents where coverage artifacts come from and how to view them.

### CI Artifacts

GitHub Actions workflow `CI` uploads:

- `python-coverage-html` from `LB-testBed/backend/htmlcov`
- `go-coverage` containing:
  - `maestro-ai-lb/coverage.out`
  - `maestro-ai-lb/coverage.txt`

Download artifacts from the workflow run page to review detailed reports.

### Local Generation

#### Python backend coverage

```bash
cd LB-testBed/backend
pip install -r requirements.txt
pytest --cov=. --cov-report=xml --cov-report=term-missing --cov-report=html
```

- HTML output: `LB-testBed/backend/htmlcov/index.html`

#### Go balancer coverage

```bash
cd maestro-ai-lb
go test ./... -covermode=atomic -coverprofile=coverage.out
go tool cover -func=coverage.out
```

### Rubric Notes

- Target 70%+ coverage on core functionality.
- Ensure critical paths include positive + negative cases.
- Keep this directory updated with links/screenshots if you publish coverage to Codecov/Coveralls.

