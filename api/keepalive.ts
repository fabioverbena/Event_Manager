import https from 'https'

// Keep-alive giornaliero per evitare la sospensione del progetto Supabase (piano Free).
// Esegue una lettura su `categorie` e una scrittura tramite la funzione `keepalive_ping`,
// che aggiorna l'unica riga della tabella `keepalive` (vedi supabase/migrations/007_keepalive.sql).

function httpsRequest(
  url: string,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body?: string
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const req = https.request(
      { hostname: parsed.hostname, path: parsed.pathname + parsed.search, method, headers },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => (data += chunk))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }))
      }
    )
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
}

export default async function handler(req: any, res: any) {
  try {
    const cronSecret = process.env.CRON_SECRET
    if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const supabaseUrl = process.env.SUPABASE_URL
    const supabaseKey = process.env.SUPABASE_ANON_KEY

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ ok: false, error: 'Missing SUPABASE_URL or SUPABASE_ANON_KEY env vars' })
    }

    const headers = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` }

    // 1) Lettura
    const read = await httpsRequest(`${supabaseUrl}/rest/v1/categorie?select=id&limit=1`, 'GET', headers)
    if (read.status < 200 || read.status >= 300) {
      console.error(`[keepalive] Supabase read FAILED: ${read.status} ${read.body}`)
      return res.status(500).json({ ok: false, error: `Read: Supabase responded with ${read.status}` })
    }

    // 2) Scrittura
    const write = await httpsRequest(
      `${supabaseUrl}/rest/v1/rpc/keepalive_ping`,
      'POST',
      { ...headers, 'Content-Type': 'application/json' },
      '{}'
    )
    if (write.status < 200 || write.status >= 300) {
      console.error(`[keepalive] Supabase write FAILED: ${write.status} ${write.body}`)
      return res.status(500).json({ ok: false, error: `Write: Supabase responded with ${write.status}` })
    }

    const lastPing = write.body.replace(/"/g, '')
    console.log(`[keepalive] Supabase ping OK (read + write), last_ping=${lastPing}`)
    return res.status(200).json({ ok: true, last_ping: lastPing })
  } catch (e: any) {
    console.error('[keepalive] error:', e?.message)
    return res.status(500).json({ ok: false, error: e?.message || 'Unknown error' })
  }
}
