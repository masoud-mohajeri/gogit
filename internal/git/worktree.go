package git

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"io/fs"
	"os"
	"strings"
	"unicode/utf8"
)

type Change struct {
	Path, Old, Index, Work string
	Conflict               bool
}
type Status struct {
	Head, Branch, Version string
	Files                 []Change
}

// Git may invoke clean filters even during status. Mask every configured
// driver for worktree reads, while leaving native writes untouched.
func (r Repo) workRead(ctx context.Context, limit int64, args ...string) (string, error) {
	keys, err := r.Read(ctx, 1<<20, "config", "--null", "--name-only", "--list")
	if err != nil {
		return "", err
	}
	var flags []string
	seen := map[string]bool{}
	for key := range strings.SplitSeq(keys, "\x00") {
		if !strings.HasPrefix(key, "filter.") {
			continue
		}
		i := strings.LastIndexByte(key, '.')
		if i <= len("filter.") || seen[key[:i]] {
			continue
		}
		prefix := key[:i]
		seen[prefix] = true
		flags = append(flags, "-c", prefix+".clean=", "-c", prefix+".process=", "-c", prefix+".required=false")
	}
	return r.Read(ctx, limit, append(flags, args...)...)
}

func (r Repo) Status(ctx context.Context) (Status, error) {
	raw, err := r.workRead(ctx, 8<<20, "status", "--porcelain=v2", "-z", "--branch", "--untracked-files=all", "--ignore-submodules=dirty", "--renames")
	if err != nil {
		return Status{}, err
	}
	s := Status{Files: []Change{}}
	root, err := os.OpenRoot(string(r))
	if err != nil {
		return Status{}, Failed
	}
	defer root.Close()
	digest := sha256.New()
	io.WriteString(digest, raw)
	fields := strings.Split(raw, "\x00")
	for len(fields) > 1 {
		line := fields[0]
		fields = fields[1:]
		if strings.HasPrefix(line, "# ") {
			if name, ok := strings.CutPrefix(line, "# branch.head "); ok {
				s.Branch = name
			}
			if hash, ok := strings.CutPrefix(line, "# branch.oid "); ok && hash != "(initial)" {
				if !oid.MatchString(hash) {
					return Status{}, Failed
				}
				s.Head = hash
			}
			continue
		}
		var f Change
		if strings.HasPrefix(line, "? ") {
			f.Path = line[2:]
			f.Work = "?"
		} else {
			if len(line) < 4 {
				return Status{}, Failed
			}
			count := map[byte]int{'1': 9, '2': 10, 'u': 11}[line[0]]
			if count == 0 {
				return Status{}, Failed
			}
			parts := strings.SplitN(line, " ", count)
			if len(parts) != count || len(parts[1]) != 2 {
				return Status{}, Failed
			}
			f.Path = parts[count-1]
			f.Conflict = line[0] == 'u'
			f.Index = strings.Trim(parts[1][:1], ".")
			f.Work = strings.Trim(parts[1][1:], ".")
			if line[0] == '2' {
				if len(fields) < 2 {
					return Status{}, Failed
				}
				f.Old = fields[0]
				fields = fields[1:]
			}
		}
		if !utf8.ValidString(f.Path) || !utf8.ValidString(f.Old) {
			return Status{}, Failed
		}
		if f.Work != "" {
			if stat, err := root.Lstat(f.Path); err == nil {
				fmt.Fprintf(digest, "/%d/%d", stat.Size(), stat.ModTime().UnixNano())
			}
		}
		s.Files = append(s.Files, f)
	}
	s.Version = fmt.Sprintf("%x", digest.Sum(nil))
	return s, nil
}

func validPath(p string) bool {
	return fs.ValidPath(p) && p != "." && !strings.ContainsAny(p, "\x00\\") && !strings.EqualFold(strings.SplitN(p, "/", 2)[0], ".git")
}

func (r Repo) WorkPatch(ctx context.Context, f Change, staged bool) (string, error) {
	if staged && f.Index == "" || !staged && f.Work == "" {
		return "", Invalid
	}
	if !staged && f.Work == "?" {
		return r.preview(f.Path)
	}
	args := []string{"diff", "--no-ext-diff", "--no-textconv", "--no-color", "--ignore-submodules=dirty"}
	if staged {
		args = append(args, "--cached")
	}
	args = append(args, "--", f.Path)
	if staged && f.Old != "" {
		args = append(args, f.Old)
	}
	return r.workRead(ctx, 2<<20, args...)
}

// Only preview regular untracked files reported by status. Never follow
// a final symlink or leave the worktree.
func (r Repo) preview(path string) (string, error) {
	if !validPath(path) {
		return "", Invalid
	}
	root, err := os.OpenRoot(string(r))
	if err != nil {
		return "", Failed
	}
	defer root.Close()
	info, err := root.Lstat(path)
	if err != nil || !info.Mode().IsRegular() {
		return "No regular file preview", nil
	}
	file, err := root.Open(path)
	if err != nil {
		return "", Failed
	}
	defer file.Close()
	opened, err := file.Stat()
	if err != nil || !os.SameFile(info, opened) {
		return "", Failed
	}
	b, err := io.ReadAll(io.LimitReader(file, (2<<20)+1))
	if err != nil {
		return "", Failed
	}
	if len(b) > 2<<20 {
		return "", TooLarge
	}
	text := string(b)
	if strings.ContainsRune(text, 0) || !utf8.Valid(b) {
		return "Binary file", nil
	}
	if text == "" {
		return "Empty file", nil
	}
	return "@@ -0,0 +1," + fmt.Sprint(strings.Count(strings.TrimSuffix(text, "\n"), "\n")+1) + " @@\n+" + strings.ReplaceAll(strings.TrimSuffix(text, "\n"), "\n", "\n+"), nil
}
func (r Repo) Tracked(ctx context.Context) ([]string, error) {
	raw, err := r.Read(ctx, 16<<20, "ls-files", "-z", "--cached", "--deduplicate")
	if err != nil {
		return nil, err
	}
	files := strings.Split(raw, "\x00")
	return files[:len(files)-1], nil
}
