#!/usr/bin/env bun
import { runCli } from "./runner.js";

const result = await runCli(process.argv.slice(2), { cwd: process.cwd(), env: { ...process.env } });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exitCode = result.exitCode;
