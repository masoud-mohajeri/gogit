package git

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"
)

type Ref struct{ Name, Hash, Kind string }

func (r Repo) Refs(ctx context.Context) ([]Ref, error) {
	raw, err := r.Read(ctx, 8<<20, "for-each-ref", "--format=%(refname)%00%(objectname)%00%(*objectname)%00%(symref)", "refs/heads", "refs/remotes", "refs/tags")
	if err != nil {
		return nil, err
	}
	refs := []Ref{}
	for line := range strings.Lines(raw) {
		f := strings.Split(strings.TrimSuffix(line, "\n"), "\x00")
		if len(f) != 4 {
			return nil, Failed
		}
		if f[3] != "" {
			continue
		}
		parts := strings.SplitN(f[0], "/", 3)
		if len(parts) != 3 {
			continue
		}
		if f[2] != "" {
			f[1] = f[2]
		}
		refs = append(refs, Ref{parts[2], f[1], parts[1]})
	}
	return refs, nil
}

type Commit struct {
	Hash, Author, Subject string
	Parents               []string
	Time                  int64
}

var Invalid = errors.New("invalid request")
var oid = regexp.MustCompile("^(?:[a-f0-9]{40}|[a-f0-9]{64})$")

const PageSize = 200

func (r Repo) History(ctx context.Context, offset int, tip, query string) ([]Commit, error) {
	return r.Log(ctx, offset, tip, query, "", false)
}
func (r Repo) Log(ctx context.Context, offset int, tip, query, path string, follow bool) ([]Commit, error) {
	args := []string{"log", "--no-ext-diff", "--no-textconv", "--no-patch", "--no-notes", "--topo-order", "--format=%H%x00%P%x00%an%x00%ct%x00%s", "-z", "--skip=" + strconv.Itoa(offset), "-n", strconv.Itoa(PageSize + 1)}
	if len(query) > 256 || strings.ContainsRune(query, 0) {
		return nil, Invalid
	}
	if query != "" {
		args = append(args, "-i", "--fixed-strings", "--grep="+query)
	}
	if tip == "" {
		args = append(args, "--exclude=refs/gogit/*", "--all")
	} else if oid.MatchString(tip) {
		args = append(args, tip)
	} else {
		return nil, Invalid
	}
	if path != "" {
		if !validPath(path) {
			return nil, Invalid
		}
		if follow {
			args = append(args, "--follow")
		} else {
			args = append(args, "--full-history")
		}
		args = append(args, "--", path)
	} else {
		args = append(args, "--")
	}
	raw, err := r.Read(ctx, 4<<20, args...)
	if err != nil {
		return nil, err
	}
	fields := strings.Split(raw, "\x00")
	out := []Commit{}
	for len(fields) > 1 {
		if len(fields) < 6 || !oid.MatchString(fields[0]) {
			return nil, Failed
		}
		stamp, err := strconv.ParseInt(fields[3], 10, 64)
		if err != nil {
			return nil, Failed
		}
		out = append(out, Commit{fields[0], fields[2], fields[4], strings.Fields(fields[1]), stamp})
		fields = fields[5:]
	}
	return out, nil
}
