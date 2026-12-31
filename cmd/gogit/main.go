package main

import (
	"context"
	"gogit/internal/cli"
	"os"
	"os/signal"
	"syscall"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if cli.Run(ctx) != nil {
		os.Exit(1)
	}
}
