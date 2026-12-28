#!/usr/bin/env node
// Like fake-hemo.mjs, but claims web#build was a cache hit whenever it missed.
import { main } from "./fake-hemo.mjs";

process.exit(main("web#build"));
