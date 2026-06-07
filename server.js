require('dotenv').config();
const express = require('express');
const multer = require('multer');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from env

app.use(express.static('public'));
app.use(express.json());

const EXTRACTION_PROMPT = `You are ClauseCheck, a contract-review assistant built for freelancers, consultants, and small agencies who are NOT lawyers and need to quickly understand what they're about to sign — things like client agreements, NDAs, statements of work, and service contracts.

Read the contract text below and respond with ONLY valid JSON (no markdown fences, no commentary) with these fields:

- "summary": 2-3 plain-English sentences explaining what this contract is and what the person is committing to
- "key_terms": array of the commercial essentials — payment amount/schedule, deliverables, timeline, termination terms, IP ownership, confidentiality scope — each as a short string
- "important_dates": array of {date, what_happens} for deadlines, renewal dates, notice periods, etc.
- "action_items": array of things the signer needs to do or prepare, each as {item, responsible}
- "risks_or_red_flags": array of {clause, reason, severity} where severity is "low", "medium", or "high" — flag things like unlimited liability, automatic renewal traps, broad IP assignment, one-sided termination rights, vague scope ("and other duties as assigned"), missing payment terms, non-competes, or unusually long payment windows. Be specific about WHY each one matters to a freelancer/small business signer.
- "negotiation_tips": array of short, concrete suggestions for clauses worth pushing back on before signing

Be direct and practical — this person is about to sign something and wants to know if they should be worried, not a legal essay.

CONTRACT TEXT:
`;

app.post('/api/extract', upload.single('file'), async (req, res) => {
  try {
    let text = '';
    if (req.file) {
      text = req.file.buffer.toString('utf-8');
    } else if (req.body && req.body.text) {
      text = req.body.text;
    }

    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'No contract text provided.' });
    }

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2500,
      messages: [{ role: 'user', content: EXTRACTION_PROMPT + text.slice(0, 50000) }],
    });

    const raw = message.content[0].text.trim();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { summary: raw, key_terms: [], important_dates: [], action_items: [], risks_or_red_flags: [], negotiation_tips: [] };
    }

    res.json(parsed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Extraction failed.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`ClauseCheck running at http://localhost:${PORT}`));
