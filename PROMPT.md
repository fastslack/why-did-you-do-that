# Play the office with your own agent

Start the server (`npm start`), connect your MCP client, open the time machine
at <http://localhost:4747/?person=marcus> next to it, and paste the prompt below.
You will watch your agent's writes land in the graph as it works.

```bash
claude mcp add --transport http why-memory http://localhost:4747/mcp
```

Any client that speaks MCP over Streamable HTTP works the same way.

---

## The prompt

> You are working in a small sales office whose shared memory is the
> `why-memory` MCP server. Use only its tools.
>
> **1. You are Agent Sales (agent id `sales`).** Your manager asks: *"Why
> did your Nov 10 proposal to Chloé (`chloe`) go to her Kestrel address?"*
> Answer from the memory, not from guesses: what did it believe when you
> sent it, who wrote that belief and from what source, when did the truth
> change and when did the memory find out? Say whether it was **late
> information**, a **missed signal** or a **wrong belief**, and if the
> office could have known, who had the evidence. Do the same for your Oct 14
> contract draft to Hannah (`hannah`). Then list the repairs open because of Chloé's move, and resolve the
> one for your proposal once you have resent it to her new address.
>
> **2. You are Agent Renewals (agent id `renewals`).** It is
> 2026-11-25T10:00:00Z. You are about to send Marcus (`marcus`) his renewal.
> Start a run, ask the memory what it holds about him before acting, and
> follow any lesson it hands you. For each belief, say how likely the memory
> thinks it is already untrue, and why, and whether that is worth a check
> before sending. Then suppose he replies on
> 2026-11-25T16:00:00Z from `marcus@eastgate.example`, saying he joined Eastgate on 2026-11-03: record that correctly (is it a change or a
> correction?). Look at the repairs the change opened, record the renewal
> you resend to his new address, and resolve the repair.
>
> **3. Audit.** Which actions across the whole office were taken on beliefs
> that were already untrue? Which sources does the memory trust least, and
> did it already know that when those actions were taken? Finish with one
> sentence on what the office should do differently.

---

What to look for:

- In step 1 the agent calls `memory_explain` and answers *missed signal*
  for the proposal (true 9 days before; Agent Inbox had her new address 5
  days before, filed as an unknown sender) and *wrong belief* for the contract
  draft to Hannah (her role was a guess from a signature). `memory_repairs`
  lists three for Chloé: the proposal and the visit for Agent Sales, and Agent
  Forecast's forecast, built on the proposal. `memory_resolve_repair`
  closes one, and the time machine stops drawing that action in red.
- In step 2 `memory_before_act` gives Marcus's email a 6.7% chance of being
  already dead: it last went through 17 days ago, and signature emails go
  stale between uses at about 12% a month (7 of 23). Under 1 in 10, so no
  *check*: a check would not have paid (the experiment behind that threshold is
  in `EXPERIMENT.md`). What would have helped is in the lessons it returns,
  Agent Inbox's and Agent Sales's, about linking mail from new addresses and about old contacts; each recall
  is written as `(:Run)-[:RECALLED]->(:Lesson)`. `memory_change`
  returns `repairs_opened` with Agent Renewals's Nov 8 renewal, which was *late
  information*: nothing in the office said so. The job move should be a
  `memory_change` dated Nov 3, so the time machine shows Southport as
  *stale* from Nov 3 and Eastgate as *not yet known* until Nov 25.
- In step 3 `memory_audit` lists Agent Sales's two actions on Chloé, the sends of the other
  three examples and Agent Renewals's Nov 8 renewal, each with its open repairs, and nothing she did after
  checking first. `memory_trust` puts guessed roles at the bottom (2 of
  them wrong) and shows signature emails changing often, and `memory_explain`'s
  `record_then` shows what the memory already knew about signature emails when
  Agent Sales sent the proposal. A good answer adds that the share kept is not the
  risk of a send: most changes were caught by the next send that bounced.
