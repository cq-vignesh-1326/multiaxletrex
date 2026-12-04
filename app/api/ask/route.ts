import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { ANSWER_FORMAT, AskSchema, readAnswer, rules, SCAN_PROMPT } from '@/lib/convoy/ask'
import { withAuth } from '@/lib/middleware'

export const maxDuration = 60

/** Reads typed text or a bill photo into quick-add entries. Nothing is stored here. */
export const POST = withAuth(async (req) => {
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'Claude is not set up' }, { status: 503 })
  const body = AskSchema.safeParse(await req.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: 'Validation failed', details: body.error.flatten() }, { status: 400 })
  const { text, image, today } = body.data

  try {
    const client = new Anthropic({ maxRetries: 0 })
    const res = image
      ? await client.beta.messages.create({
        model: 'claude-opus-5-5',
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: rules(today),
        output_config: { effort: 'medium', format: ANSWER_FORMAT },
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } },
            { type: 'text', text: SCAN_PROMPT },
          ],
        }],
      }, { timeout: 55_000 })
      : await client.beta.messages.create({
        model: 'claude-haiku-5-5',
        max_tokens: 4000,
        system: rules(today),
        output_config: { effort: 'low', format: ANSWER_FORMAT },
        messages: [{ role: 'user', content: text! }],
      }, { timeout: 10_000 })

    if (res.stop_reason !== 'end_turn') {
      console.error('Ask stopped early:', res.stop_reason)
      return NextResponse.json({ error: 'Could not read it' }, { status: 502 })
    }
    const json = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
    return NextResponse.json({ entries: readAnswer(json) })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: 'Busy, try again' }, { status: 429 })
    }
    if (e instanceof Anthropic.APIError) console.error(`Claude API error ${e.status}:`, e.message)
    else console.error('Ask failed:', e)
    return NextResponse.json({ error: 'Could not read it' }, { status: 502 })
  }
})
