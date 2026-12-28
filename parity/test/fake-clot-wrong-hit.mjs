#!/usr/bin/env node
// Like fake-clot.mjs, but claims web#build was a cache hit whenever it missed.
import { main } from "./fake-clot.mjs";

process.exit(main("web#build"));
