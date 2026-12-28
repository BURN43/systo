package main

import "testing"

func TestGreeting(t *testing.T) {
	if got := greeting("hello from shared\n"); got != "goapp: hello from shared" {
		t.Fatalf("greeting() = %q", got)
	}
}
