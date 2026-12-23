DB_URL ?= postgres://postgres:postgres@localhost:5432/elevage?sslmode=disable
PORT ?= 8080
ELEVAGE_DEMO ?= false
ELEVAGE_ACCESS_TOKEN ?=
.PHONY: dev-back dev-front build migrate seed-demo test lint clean

dev-back:
	cd backend && DATABASE_URL="$(DB_URL)" PORT="$(PORT)" ELEVAGE_DEMO="$(ELEVAGE_DEMO)" ELEVAGE_ACCESS_TOKEN="$(ELEVAGE_ACCESS_TOKEN)" go run ./cmd/api

dev-front:
	cd frontend && npm run dev

build:
	mkdir -p dist
	cd backend && go build -o ../dist/api ./cmd/api && go build -o ../dist/migrate ./cmd/migrate && go build -o ../dist/seed-demo ./cmd/seed-demo
	cd frontend && npm run build

migrate:
	cd backend && DATABASE_URL="$(DB_URL)" go run ./cmd/migrate

seed-demo:
	cd backend && ELEVAGE_DEMO=true DATABASE_URL="$(DB_URL)" go run ./cmd/seed-demo

test:
	cd backend && go test ./...
	cd frontend && npm test

lint:
	cd backend && go vet ./...

clean:
	rm -rf dist/ frontend/dist/
