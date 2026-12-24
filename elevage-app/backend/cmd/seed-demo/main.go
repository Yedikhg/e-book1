package main

import (
	"context"
	"github.com/yedikhg/elevage-app/internal/store"
	"log"
	"os"
	"time"
)

func main() {
	if os.Getenv("ELEVAGE_DEMO") != "true" {
		return
	}
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		log.Fatal("DATABASE_URL required")
	}
	db, err := store.New(dsn)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	if err := db.SeedDemo(ctx); err != nil {
		log.Fatal(err)
	}
	log.Print("synthetic demo database ready")
}
