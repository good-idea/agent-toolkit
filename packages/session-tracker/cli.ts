#!/usr/bin/env node
import { runProgram } from './src/program.js'

/* Keep process I/O at the executable boundary. */
const result = await runProgram(process.argv.slice(2), process.env)
process.stdout.write(result.stdout)
process.stderr.write(result.stderr)
process.exitCode = result.exitCode
