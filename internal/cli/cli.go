package cli

import (
	"context"
	"fmt"
	"github.com/spf13/cobra"
	"gogit/internal/repository"
	"gogit/internal/server"
	"os/exec"
	"runtime"
)

const version = "0.1.0-dev"

func Run(ctx context.Context) error {
	var port int
	var noOpen, readonly bool
	c := &cobra.Command{Use: "gogit [repository]", Short: "Git in your terminal. Clarity in your browser.", Version: version, Args: cobra.MaximumNArgs(1), SilenceUsage: true, RunE: func(c *cobra.Command, args []string) error {
		path := "."
		if len(args) > 0 {
			path = args[0]
		}
		repo, err := repository.Discover(ctx, path)
		if err != nil {
			return err
		}
		return server.Run(ctx, repo, port, readonly, func(url string) {
			if !noOpen && open(url) == nil {
				fmt.Println("gogit opened. Press Ctrl+C to stop.")
				return
			}
			fmt.Println("Private session link (keep secret):", url)
		})
	}}
	c.Flags().IntVar(&port, "port", 0, "loopback port (0 selects a free port)")
	c.Flags().BoolVar(&noOpen, "no-open", false, "print private URL instead of opening browser")
	c.Flags().BoolVar(&readonly, "readonly", false, "disable staging and commits")
	c.AddCommand(&cobra.Command{Use: "version", Run: func(*cobra.Command, []string) { fmt.Println(version) }},
		&cobra.Command{Use: "doctor", RunE: func(*cobra.Command, []string) error {
			v, err := exec.CommandContext(ctx, "git", "--version").Output()
			if err != nil {
				return err
			}
			fmt.Print(string(v))
			_, err = repository.Discover(ctx, ".")
			return err
		}})
	return c.ExecuteContext(ctx)
}
func open(url string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() {
		if cmd.Wait() != nil {
			fmt.Println("Open private session:", url)
		}
	}()
	return nil
}
