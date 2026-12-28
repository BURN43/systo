#!/usr/bin/env node
// Like fake-systo.mjs, but claims web#build was a cache hit whenever it missed.
import { main } from "./fake-systo.mjs";

process.exit(main("web#build"));
