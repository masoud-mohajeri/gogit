package git

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"time"
)

type Repo string

var TooLarge = errors.New("result exceeds viewer limit")
var Failed = errors.New("Git could not read this revision or repository")

func (r Repo) Read(ctx context.Context, limit int64, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	flags := []string{"--no-pager", "--no-lazy-fetch", "--no-replace-objects", "--literal-pathspecs", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=" + os.DevNull, "-c", "log.showSignature=false", "-c", "color.ui=false", "-c", "diff.submodule=short"}
	cmd := exec.CommandContext(ctx, "git", append(flags, args...)...)
	cmd.Dir = string(r)
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "GIT_ALLOW_PROTOCOL=")
	out, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err = cmd.Start(); err != nil {
		return "", err
	}
	b, err := io.ReadAll(io.LimitReader(out, limit+1))
	if int64(len(b)) > limit {
		cancel()
		cmd.Wait()
		return "", TooLarge
	}
	if wait := cmd.Wait(); wait != nil {
		return "", Failed
	}
	return string(b), err
}
