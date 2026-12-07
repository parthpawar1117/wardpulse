# WardPulse

**An offline-first ward console for low-cost patient monitors.**

One nurse watching many beds needs to know three things: which patient is getting worse, which alarm is only a loose sensor, and whether any data was lost when the internet dropped. WardPulse answers all three for monitors that cost thousands of rupees, not lakhs.

**Live demo: https://wardpulse-cyan.vercel.app** · [validation lab](https://wardpulse-cyan.vercel.app/#lab) (simulated data)

> Built during CODEFESTTHON 2026 (22–24 Nov 2026). The commit history in this repo is the build log.
>
> **After the hackathon:** the validation lab, the shift handover and the hosted demo were added on the
> `post-hackathon/complete` branch from 7 Dec 2026, after the deadline. The submitted build is the
> `feat/wardpulse` branch at commit `84ec39c`.
>
> **AI disclosure:** WardPulse was built with AI-assisted development. The idea, scope and product decisions were directed by the author; every step was committed in the open as it happened, with tests, and the reasoning behind the design is documented in [docs/](docs/).

## Status

| Part | State |
|---|---|
| Packet schema and validator | ✅ done, tested |
| Ward simulator (PPG + scenarios) | ✅ done, tested |
| Signal engine (SQI, NEWS2 subset, trend detection) | ✅ done, tested |
| Central station UI | ✅ done, tested |
| Alarm escalation, staff phones and audit log | ✅ done, tested |
| Offline-first sync and fleet health | ✅ done, tested |
| Validation lab and shift handover | ✅ done, tested (post-hackathon) |
| Hardware bridge (`bridge.py`) | ⏳ needs a real hub to test against |

## Run it

```bash
npm install
npm run dev      # console at http://localhost:5173
npm test         # unit tests
npm run build    # production build
```

## Validation lab

Open the console's **Validation lab** (or `/#lab`). It replays one hour of the 8-bed demo ward per seed
through the same signal engine and alarm pipeline the console uses, with nobody acknowledging anything, and
compares it with a naive bedside monitor that alarms on HR above 110 or SpO₂ below 92. The same code runs in
`npm test` (`src/lab/lab.test.ts`). Results on seeds 1–5 (40 bed-hours):

| Measure | WardPulse | Naive monitor |
|---|---|---|
| Warning before the slow deterioration crosses the threshold | **18.5 min** on average (worst seed 18.4) | 0 (it is the threshold) |
| Acute hypoxia onset → P1 emergency | **59 s** on average (worst 62 s) | — |
| Clinical false alarms on stable beds, per bed-hour | **0.00** | 0.33 |
| Readings held as untrusted while a patient moves | **98.8%** | 0% (it alarms on them) |
| Clean readings trusted | 100.0% | — |

These are simulated patients and sensors. They show the engine does what it is designed to do on the scenarios
it was designed for; they are not clinical evidence.

## Shift handover

**Shift handover** in the header freezes the ward at that moment and lists the beds to look at first (open
alarms by priority, beds not stable, node batteries below 25%), then one line per bed: status, last trusted
vitals, change over the last 10 minutes and the alarms raised, escalated and acknowledged this shift.
**Copy text** gives a plain-text version without patient names, like the staff alerts; **Print** prints only
the handover.

## How it fits together

- **Hub or simulator** sends JSON packets (see [docs/packet-schema.md](docs/packet-schema.md)).
- **Signal engine** scores signal quality, computes early-warning scores and detects trends (see [docs/engine.md](docs/engine.md)).
- **Console** shows every bed, raises and escalates alarms, and keeps working offline.

### The central station

- **Bed grid.** Each card shows a live, smoothly scrolling PPG trace, HR, SpO₂, signal quality and the partial NEWS2. Vitals the engine doesn't trust are greyed out as *held*.
- **Attention strip.** Lists the beds that need a look, most urgent first: Critical, Watch, Check sensor, Artefact, Checking, Offline.
- **Bed drawer.** Explains *why* a bed has its status: the NEWS2 breakdown, signal-quality reasons in plain words, ten-minute trend lines against the patient's own baseline, and node battery, link and packet loss.
- **Simulator.** Runs in a Web Worker at 1×, 10× or 30×. The *simulated data* label is always on screen.

### Alarms and staff phones

- **Emergencies page people.** A bed that stays critical for 15 s on trusted readings becomes a P1 emergency: a banner across the console and a page to the duty nurse's phone. If nobody acknowledges within 2 minutes, the duty doctor is paged.
- **Motion can't page anyone.** Untrusted readings neither raise nor clear alarms. On the demo ward, the motion and packet-loss beds raise nothing.
- **Acknowledge, snooze, escalate.** Emergencies can be acknowledged, never snoozed. Lower priorities can be snoozed, with a required reason. Every action is in the audit log.
- **WardPulse bot.** Staff can text `status`, `bed 5`, `alarms` or `ack 5`. Pages link to a frozen snapshot of the whole ward that needs no server. Messages never contain patient names.

See [docs/alarms.md](docs/alarms.md) for the rules, the demo timeline and the path to a real WhatsApp number.

### Offline-first

- **The internet can drop without losing anything.** Monitoring, alarms and staff phones run on the ward network. Readings queue in the browser's storage (IndexedDB) and upload to the district server when the link returns.
- **No duplicates.** A batch is deleted only when the server confirms it. If a confirmation is lost, the batch is resent, and the server recognises each reading by its key and stores it once.
- **Works with no internet at all.** After one visit, a service worker lets the console load and run offline.
- **Fleet health.** Every node's battery (with estimated time to empty), radio link and recent packet loss, flagged before a node dies.

Try **Pull the network** in the Uplink panel. See [docs/offline.md](docs/offline.md).

On the simulated demo ward, the trend detector flags a slow deterioration about 19 minutes before a conventional HR > 110 alarm would. That number comes from synthetic patients; see the caveat in the engine docs.

## Important limitations

- **Not a medical device.** WardPulse is clinical decision support for evaluation and pilots. It does not diagnose, and it has not been clinically validated.
- **The demo uses simulated patients.** Scenario data is synthetic, and any lead-time numbers shown in the demo come from those simulations, not from real patients.
- **The early-warning score is partial.** It uses only the heart-rate and SpO₂ parts of NEWS2, because low-cost PPG monitors don't measure the other vital signs.

## Licence

MIT
