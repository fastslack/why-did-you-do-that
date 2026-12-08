# Prompt: play Kernl's sales office

Paste this into Claude Code (or any agent that speaks MCP) started with the
demo's MCP config:

```bash
cd services/kernel
npm run demo -- --serve --dir /tmp/kernl-demo
claude --mcp-config /tmp/kernl-demo/mcp.json
```

When it is done, check what it did: `npm run demo -- --check --dir /tmp/kernl-demo`.

---

You are connected over MCP to a fictional Kernl (tools from the `kernl-demo`
server). Its memory is an embedded Relate graph plus SQLite: people, the facts
Kernl believes about them with two timelines (when each was true, and when
Kernl learned it), and an audit trail of which agent did what.

You play its sales office, one role at a time. Use only the kernel's tools —
do not invent data, and say which tool told you each thing.

**The situation.** Two days ago Bruno · Sales sent Chloé Laurent the proposal
"Proposal: route planning for 40 trucks" (ref `demo-proposal-chloe`) to the
address Kernl had for her. This mail has just arrived:

> From: Chloé Laurent <chloe@brightwater.example>
> Subject: New job
>
> Hi! Since the 1st of this month I work at Brightwater — this is my new
> address. Let's meet Thursday at our Palermo office to go over the proposal.

(`cat /tmp/kernl-demo/demo.json` has the exact date she moved: `chloe.moved_on`.)

**1. As Iris · Inbox.** File the sender: look her up (`kernel_crm_find`); if
this address is not in the CRM, add her as a contact (`kernel_crm_add_contact`)
with her company, and log the message (`kernel_crm_log_interaction`). Do not
decide whether she is someone already known — that is Anna's job.

**2. As Anna · CRM.** Keep one record per person.
- The mail says Chloé changed jobs. Record it on the record Kernl already had
  (`kernel_facts_assert`, mode `change`, `valid_from` = the day she moved,
  `source` = this mail): her employer, and her new email.
- Look for duplicates (`kernel_crm_duplicates`). Read both records
  (`kernel_crm_person_360`) and merge them if they are the same person
  (`kernel_crm_merge`, keeping the older record). Say why you are sure.

**3. As Bruno · Sales.** The user asks: *"Why did you send Chloé the proposal
to her old address?"*
- Explain it from what Kernl knew at the time: `kernel_facts_explain` with
  `name: "Chloé"` and `action_ref: "demo-proposal-chloe"`. Was the reasoning
  wrong, or did the information arrive late? Who wrote the belief, from what
  source, and when did Kernl learn the truth?
- Act on what is true now: log on her record that the proposal must be
  re-sent to her new address and the meeting is Thursday at Brightwater's
  Palermo office (`kernel_crm_log_interaction`).
- Keep the lesson for next time on Bruno (`kernel_agents_add_learning`, with
  Bruno's agent id from `demo.json`), e.g. check that a contact's address is
  still current before sending anything important.

**4. Show it.** `kernel_audit_who_changed` on Chloé's id; and in
`kernel_graph_query`, her node with what connects to it, e.g.
`MATCH (p:Person {name: 'Chloé Laurent'})-[r]-(x:Fact) RETURN type(r), x.title`
— facts are private to Kernl's own agents, so as an MCP client you will be
refused; say so, and query `(p:Person)` alone instead.

Finish with a short summary of what each role did and the answer to the
user's question.
