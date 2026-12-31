.PHONY: build web install test lint dev
web:
	cd web && pnpm install --frozen-lockfile --ignore-scripts && pnpm build
build: web
	go build -trimpath -o bin/gogit ./cmd/gogit
install: web
	go install ./cmd/gogit
test: web
	go test ./...
	cd web && pnpm test
lint: web
	go vet ./...
	cd web && pnpm lint
dev:
	cd web && pnpm install --frozen-lockfile --ignore-scripts
	go build -tags dev -o bin/gogit-dev ./cmd/gogit
	node web/dev.mjs "$(or $(REPO),.)"
