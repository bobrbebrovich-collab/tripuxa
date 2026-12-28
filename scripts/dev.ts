import { spawn } from 'node:child_process'

/** Сервер на 3000 и клиент с мгновенной перезагрузкой на 5173. */
const run = (args: string[]) => spawn(process.execPath, args, { stdio: 'inherit' })
const jobs = [run(['--watch', 'server/index.ts']), run(['node_modules/vite/bin/vite.js', 'client'])]
const stop = () => { for (const j of jobs) j.kill() }
for (const j of jobs) j.on('exit', stop)
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
