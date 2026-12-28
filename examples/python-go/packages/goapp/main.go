package main

import (
	"fmt"
	"os"
	"strings"
)

func main() {
	raw, err := os.ReadFile("../shared/dist/greeting.txt")
	if err != nil {
		fmt.Fprintln(os.Stderr, "missing shared build output:", err)
		os.Exit(1)
	}
	fmt.Printf("goapp: %s\n", strings.TrimSpace(string(raw)))
}
