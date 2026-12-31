package git

import (
	"context"
	"strings"
)

type File struct{ Status, Path, Old string }
type Detail struct {
	Message string
	Files   []File
}

type Revision struct {
	Repo
	Hash, Base string
}

func (v Revision) show(ctx context.Context, args ...string) (string, error) {
	if !oid.MatchString(v.Hash) {
		return "", Invalid
	}
	flags := []string{"show", "--no-notes", "--no-ext-diff", "--no-textconv", "--no-color", "--diff-merges=first-parent", "--root", "--find-renames", "--format=", v.Hash + "^{commit}"}
	if v.Base != "" {
		if !oid.MatchString(v.Base) {
			return "", Invalid
		}
		flags = []string{"diff", "--no-ext-diff", "--no-textconv", "--no-color", "--find-renames", v.Base + "^{commit}", v.Hash + "^{commit}"}
	}
	return v.Read(ctx, 2<<20, append(flags, args...)...)
}
func (r Repo) Details(ctx context.Context, hash string) (Detail, error) {
	return (Revision{Repo: r, Hash: hash}).Details(ctx)
}
func (v Revision) Details(ctx context.Context) (Detail, error) {
	d, err := v.files(ctx)
	if err != nil {
		return Detail{}, err
	}
	if v.Base != "" {
		d.Message = v.Base[:10] + " → " + v.Hash[:10]
		return d, nil
	}
	msg, err := v.show(ctx, "--format=%B", "--no-patch", "--")
	d.Message = strings.TrimSpace(msg)
	return d, err
}
func (v Revision) files(ctx context.Context) (Detail, error) {
	raw, err := v.show(ctx, "--name-status", "-z", "--")
	if err != nil {
		return Detail{}, err
	}
	d := Detail{Files: []File{}}
	parts := strings.Split(raw, "\x00")
	for len(parts) > 1 {
		if len(parts) < 3 || parts[0] == "" {
			return Detail{}, Failed
		}
		f := File{parts[0][:1], parts[1], ""}
		parts = parts[2:]
		if f.Status == "R" || f.Status == "C" {
			if len(parts) < 2 {
				return Detail{}, Failed
			}
			f.Old, f.Path = f.Path, parts[0]
			parts = parts[1:]
		}
		d.Files = append(d.Files, f)
	}
	return d, nil
}
func (r Repo) Patch(ctx context.Context, hash string, index int) (string, error) {
	return (Revision{Repo: r, Hash: hash}).Patch(ctx, index)
}
func (v Revision) Patch(ctx context.Context, index int) (string, error) {
	d, err := v.files(ctx)
	if err != nil {
		return "", err
	}
	if index < 0 || index >= len(d.Files) {
		return "", Invalid
	}
	file := d.Files[index]
	args := []string{"--patch", "--", file.Path}
	if file.Old != "" {
		args = append(args, file.Old)
	}
	return v.show(ctx, args...)
}
