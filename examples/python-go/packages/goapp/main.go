package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// greeting formats the text the shared package built.
func greeting(shared string) string {
	return "goapp: " + strings.TrimSpace(shared)
}

func main() {
	// The shared package's output lives next to this package, relative to the binary in bin/.
	exe, err := os.Executable()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	raw, err := os.ReadFile(filepath.Join(filepath.Dir(exe), "..", "..", "shared", "dist", "greeting.txt"))
	if err != nil {
		fmt.Fprintln(os.Stderr, "missing shared build output:", err)
		os.Exit(1)
	}
	fmt.Println(greeting(string(raw)))
}
