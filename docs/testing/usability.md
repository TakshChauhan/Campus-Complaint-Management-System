# Usability testing — System Usability Scale (SUS), S5-32

**Owner:** Yash  
**Reviewer:** Krish (backup: Utkarsh)  
**Required sample:** At least five first-time students  
**Status:** Instrument prepared. No participant session, score or usability result is claimed in this PR.

## 1. Objective and protocol

Evaluate whether a first-time student can complete three common tasks without coaching:

1. Register and sign in.
2. Raise a complaint with the required information.
3. Find the submitted complaint and track its current status/history.

Recruit at least five students who have not previously used CCMS. Use the same deployed build and test environment for each participant. Provide the same short task brief, but do not demonstrate the interface first. Observe silently. Do not record names, email addresses, student IDs, passwords or other direct identifiers in this report. Obtain consent before recording screen/activity; participation is voluntary.

For each participant record: anonymised participant code, task completion (yes/no), elapsed time per task, number of errors/help requests, and brief observed difficulty. Immediately after the tasks, have the participant answer the ten SUS statements below using a five-point scale from **1 Strongly disagree** to **5 Strongly agree**.

## 2. Standard SUS questionnaire

| No. | Statement | Response (1–5) |
|---|---|---|
| 1 | I think that I would like to use this system frequently. | `[TO FILL]` |
| 2 | I found the system unnecessarily complex. | `[TO FILL]` |
| 3 | I thought the system was easy to use. | `[TO FILL]` |
| 4 | I think that I would need the support of a technical person to be able to use this system. | `[TO FILL]` |
| 5 | I found the various functions in this system were well integrated. | `[TO FILL]` |
| 6 | I thought there was too much inconsistency in this system. | `[TO FILL]` |
| 7 | I would imagine that most people would learn to use this system very quickly. | `[TO FILL]` |
| 8 | I found the system very cumbersome to use. | `[TO FILL]` |
| 9 | I felt very confident using the system. | `[TO FILL]` |
| 10 | I needed to learn a lot of things before I could get going with this system. | `[TO FILL]` |

## 3. Participant task capture

| Participant code | First-time user confirmed? | Register time / errors | Raise complaint time / errors | Track complaint time / errors | Help requests / observations |
|---|---|---|---|---|---|
| P-01 | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` |
| P-02 | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` |
| P-03 | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` |
| P-04 | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` |
| P-05 | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` | `[TO FILL]` |

Add further anonymous rows if more than five users participate. Do not fabricate or backfill observations.

## 4. SUS scoring

For each participant, transform the ten responses as follows:

- Odd-numbered items (1, 3, 5, 7, 9): contribution = response − 1.
- Even-numbered items (2, 4, 6, 8, 10): contribution = 5 − response.
- Sum the ten contributions and multiply by 2.5. The result is a SUS score from 0 to 100.

`SUS = 2.5 × sum(transformed item contributions)`

Calculate each participant's score independently. Report the sample size, each anonymised score, mean and range. Do not treat the score as a percentage of users satisfied.

| Participant code | SUS score (0–100) |
|---|---|
| P-01 | `[TO FILL]` |
| P-02 | `[TO FILL]` |
| P-03 | `[TO FILL]` |
| P-04 | `[TO FILL]` |
| P-05 | `[TO FILL]` |
| Mean / range | `[TO FILL after sessions]` |

## 5. Study metadata and evidence

| Field | Value |
|---|---|
| Build / commit SHA | `[TO FILL: tested commit]` |
| Environment / URL | `[TO FILL: staging or local deployment]` |
| Session dates | `[TO FILL: actual dates]` |
| Participant count | `[TO FILL: minimum five]` |
| Consent / recording method | `[TO FILL]` |
| Evidence location | `[TO FILL: anonymised notes/screenshots]` |
| Limitations | `[TO FILL after sessions]` |

## 6. Reporting

Summarise task completion and median/mean completion time, error/help counts, recurring points of confusion and the SUS distribution. Separate participant observations from the tester's interpretation. A participant who did not complete a task must remain in the results; do not silently exclude failed sessions.
