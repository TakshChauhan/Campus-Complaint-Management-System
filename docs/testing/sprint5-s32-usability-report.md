# Sprint 5 — S5-32 Usability Testing (SUS)

## Test context

- **Application:** Campus Complaint Management System
- **Recorded environment:** https://campus-complaint-management-system-gamma.vercel.app/
- **Tested build:** The exact Vercel deployment and commit used during the participant sessions could not be established from the available test records. The repository's latest commit is not treated as the tested commit.
- **Deployment traceability:** A Vercel PR-preview deployment was recorded on 3 December 2026 at 10:27 UTC, after the six response timestamps (2 December 2026, 18:08–19:11 UTC). That later deployment is not evidence of the build used during the sessions. No deployment ID or commit SHA is therefore asserted as the participant-tested build.
- **Participants:** 6 first-time users; all six responses confirm that participants had never used CCMS before.
- **Method:** System Usability Scale (SUS), 10-item questionnaire, standard 0–100 scoring
- **Reviewer:** Krish
- **Backup:** Utkarsh

## SUS results

| Participant | SUS score |
|---|---:|
| Participant 1 | 100 |
| Participant 2 | 82.5 |
| Participant 3 | 82.5 |
| Participant 4 | 100 |
| Participant 5 | 80 |
| Participant 6 | 72.5 |
| **Mean (n=6)** | **86.25** |

### Anonymized questionnaire responses

The following table contains the ten original 1–5 responses in questionnaire order. Participant codes are replaced with neutral labels; response values are transcribed from the supplied response workbook.

| Participant | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 | Q8 | Q9 | Q10 | SUS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Participant 1 | 5 | 1 | 5 | 1 | 5 | 1 | 5 | 1 | 5 | 1 | 100 |
| Participant 2 | 5 | 2 | 4 | 1 | 4 | 2 | 5 | 3 | 4 | 1 | 82.5 |
| Participant 3 | 4 | 1 | 4 | 2 | 4 | 1 | 5 | 3 | 4 | 1 | 82.5 |
| Participant 4 | 5 | 1 | 5 | 1 | 5 | 1 | 5 | 1 | 5 | 1 | 100 |
| Participant 5 | 5 | 1 | 3 | 1 | 5 | 2 | 4 | 3 | 5 | 3 | 80 |
| Participant 6 | 5 | 3 | 4 | 1 | 5 | 1 | 3 | 4 | 5 | 4 | 72.5 |

SUS scoring follows the standard method: for odd-numbered items, subtract 1 from the response; for even-numbered items, subtract the response from 5; sum the adjusted values and multiply by 2.5. Each participant's score above is reproducible from the ten listed responses.

## Task-level evidence

Times and error counts below are reproduced as recorded. Approximate or text-form times are not converted to numeric values. Blank error fields are shown as **Not recorded**, not zero.

| Participant | Task 1: Register/sign in — outcome | Time | Errors | Task 2: Raise a complaint — outcome | Time | Errors | Task 3: Find complaint/check status — outcome | Time | Errors |
|---|---|---|---:|---|---|---:|---|---|---:|
| Participant 1 | Completed without help | Approx 3–4 seconds | Not recorded | Completed without help | Approx 10 seconds | Not recorded | Completed without help | Sub-second | Not recorded |
| Participant 2 | Completed without help | 18 seconds | 0 | Completed without help | 30 seconds | 0 | Completed without help | 25 seconds | 0 |
| Participant 3 | Completed without help | 30 seconds | 0 | Completed without help | 60 seconds | 1 | Completed without help | 60 seconds | 0 |
| Participant 4 | Completed without help | 21 seconds | 0 | Completed without help | 31 seconds | 0 | Completed without help | 35 seconds | 0 |
| Participant 5 | Completed without help | 20 seconds | 1 | Completed without help | 15 seconds | 0 | Completed without help | 18 seconds | 0 |
| Participant 6 | Completed with help | 25 seconds | 1 | Completed without help | 20 seconds | 0 | Completed without help | 15 seconds | 0 |

### Task-level totals

| Measure | Task 1 | Task 2 | Task 3 |
|---|---:|---:|---:|
| Completed without help | 5/6 | 6/6 | 6/6 |
| Completed with help | 1/6 | 0/6 | 0/6 |
| Recorded errors | 2 | 1 | 0 |
| Missing error entries | 1 | 1 | 1 |

No aggregate completion time is reported because the source mixes numeric values with approximate and text-form entries. No missing time or error value has been imputed.

## Qualitative observations and data limitations

- The recorded "Where did the participant get stuck?" responses were: "Nowhere", "Never", blank, blank, "Email verification", and blank.
- One participant's additional comment was "Very good"; the other comment fields were blank.
- All six participants confirmed first-time use.
- Error fields left blank in the workbook are treated as missing observations, not as zero errors.
- Completion-time entries are retained in their submitted forms. "Approx 3-4 seconds", "Approx 10 seconds", and "Sub-second" are not converted into numeric durations.
- The report describes six submitted responses and does not extrapolate beyond this small first-time-user sample.

## Summary

The six questionnaire response sets produce SUS scores of 100, 82.5, 82.5, 100, 80, and 72.5, with a mean of **86.25**. Five of six participants completed registration/sign-in without help; all six completed complaint submission and complaint/status lookup without help. Recorded error totals are 2 for Task 1, 1 for Task 2, and 0 for Task 3, with one unrecorded error field for each task. These results are descriptive of this six-person sample and should not be generalized beyond it.

## Source

SUS responses and task observations: supplied workbook, `CCMS Usability Test (SUS) - S5-32 (Responses).xlsx`.
