# How the match planner decides

These are 69153C Braced's own strategy rules. The app's planner (`js/strategy.js`) follows them; if the two ever disagree, this page is right and the code is wrong. Rules were set by the team on 2 Dec 2026 by answering "what would we do in this match?" for specific situations, building on the Strategy section of the engineering notebook.

## Inputs

| Input | Where it comes from |
| --- | --- |
| **Expected score** of an alliance | Sum of its two teams' **OPR** (`data/opr.json`). OPR is each team's own points per match, fitted from every Override match this season on VEX Events. Recent events count more (the latest event counts twice as much as the first). Alliance scores of 0 are left out because they are almost always disqualifications. |
| **Gap** | Opponents' expected score minus ours. Positive means they are expected to score more. |
| **Stacking** (0–3) | Notebook play style, else our scouting sheets, else estimated from OPR. 2 or more counts as a *strong stacker*. |
| **Toggle play** (0–3) | Notebook play style, else our sheets. 2 or more means the team *can hold a toggle*. |
| **Risks** | Notebook / team edits: foul or DQ risk, tips, breaks down, no auton. |

## The rules, in order

The first rule that fits the match sets the plan. Each plan has a **start** and, where the team gave one, a **switch** (what to watch for and what to change to).

**Elimination matches**

1. **Stronger opponents** (gap more than 10): steal their toggles.
2. **Even or weaker opponents** (gap 10 or less): start on colours; switch to yellows if they start stacking yellows or out-stack our colours.

**Qualification matches**

3. **Much stronger opponents** (gap 35 or more): go for their toggle. *Switch:* if they solo zone well or only stack colours, we solo zone instead.
4. **Weak partner** (stacking 0–1): we solo zone (we build a full colour stack). The partner's job:
   - can hold a toggle → guard our toggle;
   - can't hold a toggle and no foul risk → play defence and try to steal their toggle;
   - foul or DQ risk → guard our toggle.
5. **Strong partner** (stacking 2+) **and neither opponent is a strong stacker**: both of us stack colours. *Late match (from about 1:15):* one robot takes the side toggles (40 pt swing) while the other keeps stacking.
6. **Everything else, including close matches** (gap within about 10): start on colours; switch to yellows if they start stacking yellows or out-stack our colours.

**Every match**

- **Auton:** always go for the auton bonus (12 pts plus the tiebreaker). The planner still shows how our programming skills compare with the opponents' so the drive team knows what to expect.
- **Endgame:** Midfield is +8 per robot, but a toggle flip is worth more (20 pt swing), so only park if no toggle is in play. *(Notebook rule, not changed.)*
- **Watch out for:** partner risks, opponents who hold toggles, opponents with better programming skills, and records flagged as helped by partners.

## "For us" notes

Each team has two notes: **If they're our partner** and **If they're against us**. The match planner shows the one that fits the side the team is on. The first versions were split by Claude from each team's single notebook note, using only what that note already said, and are marked *Draft* until a strategist edits or confirms them in the app.

## Changing the rules

Describe the change in plain words (what situation, what we do, what makes us switch). Update this page first, then the code and its tests (`tools/test_strategy.mjs`) to match.
