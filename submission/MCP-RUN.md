# A real agent plays the office over MCP

Claude Sonnet 5.5 in Claude Code, headless (`claude -p`), with only the `why-memory` MCP tools, on a freshly seeded store, given the prompt in [PROMPT.md](../PROMPT.md) verbatim. Run on 2026-12-08 against Relate 1.4.0.

**16 tool calls, 17 turns, 34 s, USD 0.13.** Every number in the answer below
comes from a tool result shown under it; the agent had no other tools.

One slip, left as recorded: in the audit the agent's two subtotals (14 and 4)
are miscounts. Its own lists, and the `memory_audit` result in call 15, give 13
actions on stale facts and 3 on wrong beliefs, 16 in all.

Reproduce: `npm run seed`, `npm start`, save the quoted prompt from PROMPT.md
as `prompt.txt` and the server as `mcp.json`
(`{"mcpServers":{"why-memory":{"type":"http","url":"http://localhost:4747/mcp"}}}`), then

```bash
claude -p "$(cat prompt.txt)" --model claude-sonnet-5-5 \
  --mcp-config mcp.json --strict-mcp-config --allowedTools mcp__why-memory --tools ""
```

### 1. `memory_explain`

```json
{
 "agent": "sales",
 "person": "chloe"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "ms_in_relate": 2.26,
  "explanations": [
    {
      "agent": "Agent Sales",
      "run": "run-sales-1110",
      "acted_at": "2026-11-10T14:30:00.000Z",
      "tool": "email_send",
      "summary": "Q1 proposal to chloe.laurent@kestrel-logistics.example",
      "person": "Chloé Laurent",
      "predicate": "email",
      "believed": "chloe.laurent@kestrel-logistics.example",
      "written_by": "Agent CRM",
      "source": "email signature",
      "truth": "chloe@brightwater.example",
      "verdict": "missed signal",
      "true_days_before": 9,
      "learned_days_after": 2,
      "signal": "mail from chloe@brightwater.example signed \"Chloé L., purchasing, Brightwater\" — filed as a new, unknown sender",
      "signal_at": "2026-11-05T09:12:00.000Z",
      "signal_received_by": "Agent Inbox",
      "signal_days_before": 5,
      "record_then": {
        "changed": 7,
        "late_days": 36.142857142857146,
        "n": 14,
        "predicate": "email",
        "source": "email signature",
        "stale_after_days": 54,
        "trust": 0.5,
        "wrong": 0
      }
    },
    {
      "agent": "Agent Sales",
      "run": "run-sales-1110",
      "acted_at": "2026-11-10T14:30:00.000Z",
      "tool": "email_send",
      "summary": "Q1 proposal to chloe.laurent@kestrel-logistics.example",
      "person": "Chloé Laurent",
      "predicate": "works_at",
      "believed": "Kestrel Logistics",
      "written_by": "Agent CRM",
      "source": "email signature",
      "truth": "Brightwater",
      "verdict": "missed signal",
      "true_days_before": 9,
      "learned_days_after": 2,
      "signal": "mail from chloe@brightwater.example signed \"Chloé L., purchasing, Brightwater\" — filed as a new, unknown sender",
      "signal_at": "2026-11-05T09:12:00.000Z",
      "signal_received_by": "Agent Inbox",
      "signal_days_before": 5,
      "record_then": {
        "changed": 7,
        "late_days": 36.142857142857146,
        "n": 14,
        "predicate": "works_at",
        "source": "email signature",
        "stale_after_days": 54,
        "trust": 0.5,
        "wrong": 0
      }
    },
    {
      "agent": "Agent Sales",
      "run": "run-sales-1110-visit",
      "acted_at": "2026-11-10T16:00:00.000Z",
      "tool": "calendar_invite",
      "summary": "visit at Kestrel Logistics's office, Nov 20",
      "person": "Chloé Laurent",
      "predicate": "works_at",
      "believed": "Kestrel Logistics",
      "written_by": "Agent CRM",
      "source": "email signature",
      "truth": "Brightwater",
      "verdict": "missed signal",
      "true_days_before": 9,
      "learned_days_after": 1,
      "signal": "mail from chloe@brightwater.example signed \"Chloé L., purchasing, Brightwater\" — filed as a new, unknown sender",
      "signal_at": "2026-11-05T09:12:00.000Z",
      "signal_received_by": "Agent Inbox",
      "signal_days_before": 5,
      "record_then": {
        "changed": 7,
        "late_days": 36.142857142857146,
        "n": 14,
        "predicate": "works_at",
        "source": "email signature",
        "stale_after_days": 54,
        "trust": 0.5,
        "wrong": 0
      }
    }
  ]
}
```
</details>

### 2. `memory_explain`

```json
{
 "agent": "sales",
 "person": "hannah"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "ms_in_relate": 1.73,
  "explanations": [
    {
      "agent": "Agent Sales",
      "run": "run-sales-1014",
      "acted_at": "2026-10-14T11:00:00.000Z",
      "tool": "email_send",
      "summary": "contract draft for the Head of purchasing to sign",
      "person": "Hannah Becker",
      "predicate": "role",
      "believed": "Head of purchasing",
      "written_by": "Agent CRM",
      "source": "a guess from the signature",
      "truth": "Purchasing assistant",
      "verdict": "wrong belief",
      "true_days_before": null,
      "learned_days_after": 6,
      "signal": null,
      "signal_at": null,
      "signal_received_by": null,
      "signal_days_before": null,
      "record_then": {
        "changed": 0,
        "late_days": null,
        "n": 3,
        "predicate": "role",
        "source": "a guess from the signature",
        "stale_after_days": null,
        "trust": 0.6,
        "wrong": 1
      }
    },
    {
      "agent": "Agent Sales",
      "run": "run-sales-1014-signing",
      "acted_at": "2026-10-14T15:00:00.000Z",
      "tool": "calendar_invite",
      "summary": "signing meeting with the Head of purchasing, Oct 23",
      "person": "Hannah Becker",
      "predicate": "role",
      "believed": "Head of purchasing",
      "written_by": "Agent CRM",
      "source": "a guess from the signature",
      "truth": "Purchasing assistant",
      "verdict": "wrong belief",
      "true_days_before": null,
      "learned_days_after": 6,
      "signal": null,
      "signal_at": null,
      "signal_received_by": null,
      "signal_days_before": null,
      "record_then": {
        "changed": 0,
        "late_days": null,
        "n": 3,
        "predicate": "role",
        "source": "a guess from the signature",
        "stale_after_days": null,
        "trust": 0.6,
        "wrong": 1
      }
    }
  ]
}
```
</details>

### 3. `memory_repairs`

```json
{
 "person": "chloe"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "ms_in_relate": 0.704,
  "repairs": [
    {
      "id": "repair-run-sales-1110-run-crm-1112",
      "status": "open",
      "depth": 0,
      "at": "2026-11-12T14:50:00.000Z",
      "note": null,
      "via": "run-sales-1110",
      "agent": "Agent Sales",
      "run": "run-sales-1110",
      "task": "send the Q1 proposal",
      "was": [
        "email = chloe.laurent@kestrel-logistics.example",
        "works_at = Kestrel Logistics"
      ],
      "now": [
        "email = chloe@brightwater.example",
        "works_at = Brightwater"
      ],
      "actions": [
        {
          "at": "2026-11-10T14:30:00.000Z",
          "person": "Chloé Laurent",
          "summary": "Q1 proposal to chloe.laurent@kestrel-logistics.example",
          "tool": "email_send"
        }
      ],
      "outputs": [
        {
          "kind": "proposal",
          "summary": "Q1 proposal for Kestrel Logistics, 40k"
        }
      ],
      "used": [],
      "suggestion": "Agent Sales: redo email_send \"Q1 proposal to chloe.laurent@kestrel-logistics.example\" — it relied on email = chloe.laurent@kestrel-logistics.example, works_at = Kestrel Logistics; now email = chloe@brightwater.example, works_at = Brightwater."
    },
    {
      "id": "repair-run-forecast-1111-run-crm-1112",
      "status": "open",
      "depth": 1,
      "at": "2026-11-12T14:50:00.000Z",
      "note": null,
      "via": "run-sales-1110",
      "agent": "Agent Forecast",
      "run": "run-forecast-1111",
      "task": "build the Q1 forecast",
      "was": [
        "email = chloe.laurent@kestrel-logistics.example",
        "works_at = Kestrel Logistics"
      ],
      "now": [
        "email = chloe@brightwater.example",
        "works_at = Brightwater"
      ],
      "actions": [],
      "outputs": [
        {
          "kind": "forecast",
          "summary": "Q1 forecast: Kestrel Logistics 40k"
        }
      ],
      "used": [
        "Q1 proposal for Kestrel Logistics, 40k"
      ],
      "suggestion": "Agent Forecast: recompute forecast \"Q1 forecast: Kestrel Logistics 40k\" — built on \"Q1 proposal for Kestrel Logistics, 40k\", which relied on email = chloe.laurent@kestrel-logistics.example, works_at = Kestrel Logistics."
    },
    {
      "id": "repair-run-sales-1110-visit-run-crm-1112",
      "status": "open",
      "depth": 0,
      "at": "2026-11-12T14:50:00.000Z",
      "note": null,
      "via": "run-sales-1110-visit",
      "agent": "Agent Sales",
      "run": "run-sales-1110-visit",
      "task": "book a visit",
      "was": [
        "works_at = Kestrel Logistics"
      ],
      "now": [
        "works_at = Brightwater"
      ],
      "actions": [
        {
          "at": "2026-11-10T16:00:00.000Z",
          "person": "Chloé Laurent",
          "summary": "visit at Kestrel Logistics's office, Nov 20",
          "tool": "calendar_invite"
        }
      ],
      "outputs": [],
      "used": [],
      "suggestion": "Agent Sales: redo calendar_invite \"visit at Kestrel Logistics's office, Nov 20\" — it relied on works_at = Kestrel Logistics; now works_at = Brightwater."
    }
  ]
}
```
</details>

### 4. `memory_start_run`

```json
{
 "agent": "renewals",
 "task": "Send Marcus his renewal",
 "at": "2026-11-25T10:00:00Z"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "run": "run-30b2f6aa"
}
```
</details>

### 5. `memory_before_act`

```json
{
 "run": "run-30b2f6aa",
 "person": "marcus",
 "at": "2026-11-25T10:00:00Z"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "ms_in_relate": 8.21,
  "beliefs": [
    {
      "id": "f-marcus-email",
      "predicate": "email",
      "value": "marcus@southport.example",
      "source": "email signature",
      "written_by": "Agent CRM",
      "age_days": 68,
      "record": {
        "changed": 8,
        "late_days": 33,
        "n": 14,
        "predicate": "email",
        "source": "email signature",
        "stale_after_days": 40,
        "trust": 0.44,
        "wrong": 0
      },
      "use": {
        "first": false,
        "since_proof_days": 17,
        "risk": 0.06690329673263495,
        "why": "it last went through 17 days ago; email facts go stale between uses at about 12% a month (7 of 23 later uses found one gone)"
      },
      "check": null
    },
    {
      "id": "f-marcus-works",
      "predicate": "works_at",
      "value": "Southport",
      "source": "email signature",
      "written_by": "Agent CRM",
      "age_days": 68,
      "record": {
        "changed": 8,
        "late_days": 33,
        "n": 14,
        "predicate": "works_at",
        "source": "email signature",
        "stale_after_days": 40,
        "trust": 0.44,
        "wrong": 0
      },
      "use": {
        "first": false,
        "since_proof_days": 17,
        "risk": 0.030112835557802642,
        "why": "it last went through 17 days ago; works_at facts go stale between uses at about 5.3% a month (1 of 1 later uses found one gone)"
      },
      "check": null
    }
  ],
  "lessons": [
    {
      "id": "lesson-inbox-unknown-sender",
      "text": "A mail from an unknown address signed with the name of someone we know may be that person: link it (or ask) before filing it as new.",
      "by": "Agent Inbox",
      "predicate": "email",
      "from_action": "received · mail from chloe@brightwater.example signed \"Chloé L., purchasing, Brightwater\" — filed as a new, unknown sender"
    },
    {
      "id": "lesson-sales-email",
      "text": "An address can go dead between two sends with no bounce yet: before a proposal, look for recent mail signed with the person's name from a new address.",
      "by": "Agent Sales",
      "predicate": "email",
      "from_action": "email_send · Q1 proposal to chloe.laurent@kestrel-logistics.example"
    },
    {
      "id": "lesson-sales-old-contact",
      "text": "Before a campaign to someone nobody has written to in months, ask how long ago the address last went through.",
      "by": "Agent Sales",
      "predicate": "email",
      "from_action": "email_send · year-end offer to ethan@summitridge.example"
    }
  ],
  "loose_signals": []
}
```
</details>

### 6. `memory_start_run`

```json
{
 "agent": "sales",
 "task": "Resend Q1 proposal to Chloé's new address"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "run": "run-8e127d4b"
}
```
</details>

### 7. `memory_act`

```json
{
 "run": "run-30b2f6aa",
 "person": "marcus",
 "tool": "email_send",
 "summary": "Renewal to marcus@southport.example",
 "at": "2026-11-25T10:00:00Z",
 "relied_on": [
  "f-marcus-email",
  "f-marcus-works"
 ]
}
```

<details><summary>what the memory answered</summary>

```json
{
  "recorded_at": "2026-11-25T10:00:00.000Z"
}
```
</details>

### 8. `memory_act`

```json
{
 "run": "run-8e127d4b",
 "person": "chloe",
 "tool": "email_send",
 "summary": "Q1 proposal resent to chloe@brightwater.example"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "recorded_at": "2026-12-08T19:16:37.788Z"
}
```
</details>

### 9. `memory_receive`

```json
{
 "run": "run-30b2f6aa",
 "from": "marcus@eastgate.example",
 "person": "marcus",
 "summary": "Marcus replies: he joined Eastgate on 2026-11-03",
 "at": "2026-11-25T16:00:00Z"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "signal": "sig-97704526"
}
```
</details>

### 10. `memory_change`

```json
{
 "run": "run-30b2f6aa",
 "fact": "f-marcus-email",
 "object": "marcus@eastgate.example",
 "source": "email from Marcus",
 "valid_from": "2026-11-03T00:00:00Z",
 "at": "2026-11-25T16:00:00Z"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "fact": "fact-ebc89964",
  "repairs_opened": [
    {
      "id": "repair-run-30b2f6aa-run-30b2f6aa",
      "agent": "Agent Renewals",
      "depth": 0,
      "suggestion": "Agent Renewals: redo email_send \"Renewal to marcus@southport.example\" — it relied on email = marcus@southport.example; now email = marcus@eastgate.example."
    },
    {
      "id": "repair-run-renewals-1108-run-30b2f6aa",
      "agent": "Agent Renewals",
      "depth": 0,
      "suggestion": "Agent Renewals: redo email_send \"renewal notice R-118 to marcus@southport.example\" — it relied on email = marcus@southport.example; now email = marcus@eastgate.example."
    }
  ]
}
```
</details>

### 11. `memory_change`

```json
{
 "run": "run-30b2f6aa",
 "fact": "f-marcus-works",
 "object": "Eastgate",
 "source": "email from Marcus",
 "valid_from": "2026-11-03T00:00:00Z",
 "at": "2026-11-25T16:00:00Z"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "fact": "fact-059ee122",
  "repairs_opened": [
    {
      "id": "repair-run-30b2f6aa-run-30b2f6aa",
      "agent": "Agent Renewals",
      "depth": 0,
      "suggestion": "Agent Renewals: redo email_send \"Renewal to marcus@southport.example\" — it relied on works_at = Southport, email = marcus@southport.example; now works_at = Eastgate, email = marcus@eastgate.example."
    },
    {
      "id": "repair-run-renewals-1108-run-30b2f6aa",
      "agent": "Agent Renewals",
      "depth": 0,
      "suggestion": "Agent Renewals: redo email_send \"renewal notice R-118 to marcus@southport.example\" — it relied on works_at = Southport, email = marcus@southport.example; now works_at = Eastgate, email = marcus@eastgate.example."
    }
  ]
}
```
</details>

### 12. `memory_act`

```json
{
 "run": "run-30b2f6aa",
 "person": "marcus",
 "tool": "email_send",
 "summary": "Renewal resent to marcus@eastgate.example",
 "at": "2026-11-25T16:30:00Z"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "recorded_at": "2026-11-25T16:30:00.000Z"
}
```
</details>

### 13. `memory_resolve_repair`

```json
{
 "repair": "repair-run-sales-1110-run-crm-1112",
 "run": "run-8e127d4b",
 "note": "Q1 proposal resent to chloe@brightwater.example"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "ok": true
}
```
</details>

### 14. `memory_resolve_repair`

```json
{
 "repair": "repair-run-30b2f6aa-run-30b2f6aa",
 "run": "run-30b2f6aa",
 "note": "Renewal resent to marcus@eastgate.example",
 "at": "2026-11-25T16:30:00Z"
}
```

<details><summary>what the memory answered</summary>

```json
{
  "ok": true
}
```
</details>

### 15. `memory_audit`

```json
{}
```

<details><summary>what the memory answered</summary>

```json
{
  "ms_in_relate": 1.941,
  "actions": [
    {
      "agent": "Agent Sales",
      "at": "2026-04-28T10:00:00.000Z",
      "tool": "email_send",
      "on": "Megan Foster",
      "stale": [
        "email = megan@pinecrest.example"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-05-16T10:00:00.000Z",
      "tool": "email_send",
      "on": "Victoria Hughes",
      "stale": [
        "role = Head of sales"
      ],
      "late": 0,
      "wrong": 1,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-06-10T10:00:00.000Z",
      "tool": "email_send",
      "on": "Daniel Kowalski",
      "stale": [
        "email = daniel@coldharbor.example"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-06-18T10:00:00.000Z",
      "tool": "email_send",
      "on": "Ryan Mitchell",
      "stale": [
        "email = ryan@northlight.example"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-06-25T10:00:00.000Z",
      "tool": "email_send",
      "on": "Sophie Dubois",
      "stale": [
        "email = sophie@clearwaterfoods.example"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-07-08T10:00:00.000Z",
      "tool": "email_send",
      "on": "Stefan Novak",
      "stale": [
        "email = stefan@snowline.example"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-10-14T11:00:00.000Z",
      "tool": "email_send",
      "on": "Hannah Becker",
      "stale": [
        "role = Head of purchasing"
      ],
      "late": 0,
      "wrong": 1,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-10-14T15:00:00.000Z",
      "tool": "calendar_invite",
      "on": "Hannah Becker",
      "stale": [
        "role = Head of purchasing"
      ],
      "late": 0,
      "wrong": 1,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-11-04T10:30:00.000Z",
      "tool": "email_send",
      "on": "Ethan Caldwell",
      "stale": [
        "email = ethan@summitridge.example",
        "works_at = Summit Ridge"
      ],
      "late": 2,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-11-04T12:00:00.000Z",
      "tool": "calendar_invite",
      "on": "Ethan Caldwell",
      "stale": [
        "email = ethan@summitridge.example"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Renewals",
      "at": "2026-11-06T10:00:00.000Z",
      "tool": "email_send",
      "on": "Ingrid Solberg",
      "stale": [
        "email = ingrid@sunfieldcellars.example",
        "works_at = Sunfield Cellars"
      ],
      "late": 2,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Renewals",
      "at": "2026-11-06T11:00:00.000Z",
      "tool": "calendar_invite",
      "on": "Ingrid Solberg",
      "stale": [
        "works_at = Sunfield Cellars"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Renewals",
      "at": "2026-11-08T10:00:00.000Z",
      "tool": "email_send",
      "on": "Marcus Hale",
      "stale": [
        "email = marcus@southport.example",
        "works_at = Southport"
      ],
      "late": 2,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Sales",
      "at": "2026-11-10T14:30:00.000Z",
      "tool": "email_send",
      "on": "Chloé Laurent",
      "stale": [
        "email = chloe.laurent@kestrel-logistics.example",
        "works_at = Kestrel Logistics"
      ],
      "late": 2,
      "wrong": 0,
      "repairs_open": 0
    },
    {
      "agent": "Agent Sales",
      "at": "2026-11-10T16:00:00.000Z",
      "tool": "calendar_invite",
      "on": "Chloé Laurent",
      "stale": [
        "works_at = Kestrel Logistics"
      ],
      "late": 1,
      "wrong": 0,
      "repairs_open": 1
    },
    {
      "agent": "Agent Renewals",
      "at": "2026-11-25T10:00:00.000Z",
      "tool": "email_send",
      "on": "Marcus Hale",
      "stale": [
        "email = marcus@southport.example",
        "works_at = Southport"
      ],
      "late": 2,
      "wrong": 0,
      "repairs_open": 0
    }
  ]
}
```
</details>

### 16. `memory_trust`

```json
{}
```

<details><summary>what the memory answered</summary>

```json
{
  "ms_in_relate": 0.57,
  "at": "now",
  "sources": [
    {
      "source": "email signature",
      "predicate": "email",
      "n": 14,
      "changed": 9,
      "wrong": 0,
      "late_days": 31.77777777777778,
      "stale_after_days": 45,
      "trust": 0.38
    },
    {
      "source": "email signature",
      "predicate": "works_at",
      "n": 14,
      "changed": 9,
      "wrong": 0,
      "late_days": 31.77777777777778,
      "stale_after_days": 45,
      "trust": 0.38
    },
    {
      "source": "a guess from the signature",
      "predicate": "role",
      "n": 3,
      "changed": 0,
      "wrong": 2,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.4
    },
    {
      "source": "email from Marcus",
      "predicate": "email",
      "n": 1,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.67
    },
    {
      "source": "email from Marcus",
      "predicate": "works_at",
      "n": 1,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.67
    },
    {
      "source": "email signature",
      "predicate": "lives_in",
      "n": 1,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.67
    },
    {
      "source": "her email of Nov 12",
      "predicate": "email",
      "n": 1,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.67
    },
    {
      "source": "her email of Nov 12",
      "predicate": "works_at",
      "n": 1,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.67
    },
    {
      "source": "after a bounce",
      "predicate": "email",
      "n": 7,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.89
    },
    {
      "source": "after a bounce",
      "predicate": "works_at",
      "n": 7,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.89
    },
    {
      "source": "call notes",
      "predicate": "role",
      "n": 10,
      "changed": 0,
      "wrong": 0,
      "late_days": null,
      "stale_after_days": null,
      "trust": 0.92
    }
  ]
}
```
</details>

## The agent's answer

## 1. Sales: why the Nov 10 proposal went to Kestrel

**Chloé (`chloe`)**
- **What the memory believed:** email `chloe.laurent@kestrel-logistics.example` and works_at Kestrel Logistics. Agent CRM wrote both, from the source "email signature".
- **When the truth changed:** she had moved to Brightwater 9 days before the send, so around Nov 1. The memory learned this 2 days after the send, from her Nov 12 email. The new facts are `chloe@brightwater.example` and Brightwater.
- **Verdict: missed signal.** On Nov 5, 5 days before the send, Agent Inbox received a mail from `chloe@brightwater.example`. It was signed "Chloé L., purchasing, Brightwater", and Inbox filed it as a new, unknown sender. The evidence was in the office, and nobody linked it to Chloé.
- **Other action affected:** the Nov 10 calendar invite for a visit at Kestrel's office, which has the same cause.

**Hannah (`hannah`), Oct 14 contract draft**
- **What the memory believed:** role "Head of purchasing". Agent CRM wrote it, from the source "a guess from the signature".
- **What was true:** she is a Purchasing assistant. The memory learned this 6 days after the send.
- **Verdict: wrong belief.** The fact was never true, and no signal existed earlier. The Oct 14 signing-meeting invite rested on the same belief.
- **Who had the evidence:** nobody. The fault was in writing a guess down as a fact.

**Open repairs from Chloé's move** (before I resolved the first one)
1. Sales: redo the Nov 10 proposal email.
2. Forecast: recompute "Q1 forecast: Kestrel Logistics 40k", which was built on that proposal.
3. Sales: redo the Kestrel visit invite for Nov 20.

I recorded a resend of the proposal to `chloe@brightwater.example` and resolved repair 1. The forecast and visit-invite repairs are still open. I did not re-send the invite.

## 2. Renewals: Marcus

**Before acting** (the memory's own risk figures, as of 2026-11-25):

| Belief | Source | Chance already untrue | Why | Check? |
|---|---|---|---|---|
| email `marcus@southport.example` | email signature | about 6.7% | It last went through 17 days earlier. Email facts go stale at about 12% a month. | No (below the 10% threshold) |
| works_at Southport | email signature | about 3% | It last went through 17 days earlier. | No |

- **Lessons it handed me:** look for recent mail signed with Marcus's name from a new address, and link unknown senders before filing them as new. There were no loose signals on Marcus, so nothing contradicted the beliefs.
- **What I did:** I sent the renewal to the Southport address at 10:00 on that basis.
- **Caveat on the risk figures:** the source's own track record is weak (trust 0.44, and its facts went stale about 33 days late on average). The per-use risk is low only because the address had gone through recently.

**His reply:** at 2026-11-25T16:00 he wrote from `marcus@eastgate.example` that he joined Eastgate on 2026-11-03.
- **Recorded as a change, not a correction.** The Southport facts were true until Nov 3, so I used `memory_change` with valid_from 2026-11-03. Both email and works_at were updated.
- **Repairs opened:**
  - my 11-25 renewal;
  - the earlier Nov 8 renewal notice R-118, which also went to Southport.
- **What I did about them:** I recorded the renewal resent to `marcus@eastgate.example` and resolved the repair for the 11-25 send. The R-118 repair is still open. The resend I recorded covers the renewal, but I haven't tied it to R-118.

## 3. Audit

- **Scale:** 16 outbound actions across the office were taken on beliefs that were already untrue. Two of them (the Nov 10 Chloé proposal and Marcus's Nov 25 renewal) now have their repairs closed.
- **Stale facts (14 actions):** Megan, Daniel, Ryan, Sophie, Stefan, Ethan (two actions), Ingrid (two), Marcus (two) and Chloé (two). Most were learned 1–2 days after the action.
- **Wrong beliefs (4 actions):** Victoria's role, plus Hannah's two actions.
- **Least-trusted sources:**
  - "email signature" is the weakest for email and works_at: trust 0.38, 9 of 14 facts later changed, and about 32 days late on average.
  - "a guess from the signature" for role is next, at 0.40, with 2 of 3 wrong.
  - The most reliable sources are call notes (0.92) and "after a bounce" (0.89).
- **Did it know at the time?** Partly. When Chloé's proposal went out, the signature source already showed trust 0.5, with 7 of 14 changed and 36 days late on average. The memory had that record and nothing forced a check. For Hannah, the guess source had a record of 1 wrong in 3. Trust is only a descriptive share, and per-use risk was what the memory actually used. For Marcus that risk was low, yet the belief was stale.

**What to change:** treat signature-derived facts as short-lived (about 45 days), and make Inbox link any unknown sender signed with a known name to that person before filing it.
