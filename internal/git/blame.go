package git

import (
	"context"
	"strings"
)

type Annotation struct{ Hash, Author, Subject, Text string }

func (r Repo) Blame(ctx context.Context, hash, path string) ([]Annotation, error) {
	if !oid.MatchString(hash) || !validPath(path) {
		return nil, Invalid
	}
	raw, err := r.Read(ctx, 4<<20, "blame", "--line-porcelain", "--no-textconv", hash+"^{commit}", "--", path)
	if err != nil {
		return nil, err
	}
	if strings.ContainsRune(raw, 0) {
		return nil, Invalid
	}
	out := []Annotation{}
	var a Annotation
	for line := range strings.Lines(raw) {
		line = strings.TrimSuffix(line, "\n")
		if a.Hash == "" {
			a.Hash, _, _ = strings.Cut(line, " ")
			if !oid.MatchString(a.Hash) {
				return nil, Failed
			}
		} else if text, ok := strings.CutPrefix(line, "\t"); ok {
			a.Text = text
			out = append(out, a)
			a = Annotation{}
		} else if name, ok := strings.CutPrefix(line, "author "); ok {
			a.Author = name
		} else if summary, ok := strings.CutPrefix(line, "summary "); ok {
			a.Subject = summary
		}
	}
	return out, nil
}
