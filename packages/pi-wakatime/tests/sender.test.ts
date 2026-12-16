import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Heartbeat } from '../extensions/activity.js'
import { createSender, type DeliveryIssue, heartbeatArgs } from '../extensions/sender.js'

const cwd = path.resolve('fixture with spaces', 'subdir')
const human: Heartbeat = { cwd, label: 'human', time: 1_800_000_000_125 }
const agent: Heartbeat = { cwd, label: 'agent', time: 1_800_000_002_200 }

describe('CLI delivery', () => {
  it('passes the exact entity and original event time without overriding CLI project or privacy settings', () => {
    const args = heartbeatArgs(human)
    expect(args[args.indexOf('--entity') + 1]).toBe(path.join(cwd, '.pi-activity-human.wakatime'))
    expect(args[args.indexOf('--time') + 1]).toBe('1800000000.125')
    expect(args).toContain('--is-unsaved-entity')
    expect(args).toContain('--sync-ai-disabled')
    for (
      const flag of [
        '--project',
        '--alternate-project',
        '--project-folder',
        '--hide-project-folder',
        '--category',
      ]
    ) {
      expect(args).not.toContain(flag)
    }
  })

  it('serializes pending heartbeats without relabeling them and drains on shutdown', async () => {
    const delivered: Heartbeat[] = []
    const issues: DeliveryIssue[] = []
    let release = () => {}
    const firstSend = new Promise<void>((resolve) => {
      release = resolve
    })
    const sender = createSender((issue) => issues.push(issue), async (heartbeat) => {
      delivered.push(heartbeat)
      if (heartbeat.label === 'human') await firstSend
    })
    sender.enqueue(human)
    sender.enqueue(agent)
    await Promise.resolve()
    expect(delivered).toEqual([human])
    const closed = sender.close()
    sender.enqueue({ ...agent, label: 'unknown' })
    release()
    await closed
    expect(delivered).toEqual([human, agent])
    expect(issues).toEqual([])
  })

  it('reports missing and failed CLI delivery without poisoning the queue or exposing CLI output', async () => {
    const issues: DeliveryIssue[] = []
    const delivered: string[] = []
    let attempted = 0
    const sender = createSender((issue) => issues.push(issue), async (heartbeat) => {
      attempted++
      if (attempted <= 2) throw Object.assign(new Error('private CLI detail'), { code: 'ENOENT' })
      if (attempted === 3) throw Object.assign(new Error('private CLI detail'), { code: 112 })
      if (attempted === 4) throw Object.assign(new Error('private CLI detail'), { killed: true })
      delivered.push(heartbeat.label)
    })
    for (let i = 0; i < 5; i++) {
      sender.enqueue(i === 4 ? agent : human)
      await new Promise((resolve) => setImmediate(resolve))
    }
    await sender.close()
    expect(issues).toEqual(['missing-cli', 'send-failed'])
    expect(delivered).toEqual(['agent'])
  })

  it('aborts a stalled CLI on shutdown without starting stale queued sends', async () => {
    const attempted: string[] = []
    const sender = createSender(() => {}, (heartbeat, signal) =>
      new Promise<void>((_, reject) => {
        attempted.push(heartbeat.label)
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }), 10)
    sender.enqueue(human)
    sender.enqueue(agent)
    await sender.close()
    expect(attempted).toEqual(['human'])
  })
})
