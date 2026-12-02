# SUS usability study — S5-32

**Owner:** Yash  
**Reviewer:** Krish (backup: Utkarsh)  
**Required sample:** At least five first-time CCMS student users  
**Study status:** Study protocol and scoring tool are ready. Participant sessions and SUS results are **not yet collected**. Do not submit blank/template rows as study results.

## 1. What this study measures

Each participant completes the same three tasks, without a demonstration or step-by-step coaching:

1. Register a student account.
2. Raise a complaint.
3. Find the status of the complaint they just raised.

Immediately afterwards, each participant answers the standard ten-question System Usability Scale (SUS). Record elapsed time, errors/help requests and where the participant got stuck. Use the same build, environment, test data and task wording for all participants.

**Completion rule:** S5-32 is not complete until at least five eligible first-time students have completed the tasks and submitted all ten SUS responses. A questionnaire template, a general complaint survey, or the project's existing elicitation CSV is not a substitute.

## 2. Participants, consent and privacy

Recruit at least five students who have never used CCMS before. Assign codes P01, P02, P03, P04 and P05. Add P06 onward if more students participate.

Before the session, read this:

> We are evaluating the CCMS application, not you. You will try three short tasks and answer ten opinion statements. Taking part is voluntary. You may stop at any time. We will record only an anonymous participant code, task time, observed errors and your questionnaire answers. We will not record your name, email, student ID, password or other direct identifier in the report. Your answers will be used for this course usability evaluation.

Ask: **“Do you agree to take part in this usability session?”** Record only Yes/No. Do not collect questionnaire responses from anyone who says No. Screen recording is optional and requires separate explicit permission; written observations are enough.

Use a controlled test environment and test accounts/test data. Do not ask participants to submit real complaints or disclose personal information. Keep login details with the facilitator; never put passwords into the response sheet. Do not run a study on production unless the project lead has explicitly authorised the test and safe test data.

Eligibility check: **“Have you ever used CCMS before today?”** Only participants answering No count toward the required five first-time users.

## 3. Prepare the study before inviting participants

The facilitator should do these checks once, before P01:

- Confirm the exact application build/commit and environment. Use the same one for all participants.
- Confirm the environment is available, seeded and safe for test data. If registration requires email verification, prepare a controlled test mailbox/account for each session and test the verification path before starting.
- Prepare three unique test accounts or a controlled registration mechanism. Never reuse an account in a way that makes the next participant skip registration.
- Prepare one neutral complaint scenario and the required test location/category. Example scenario: **“The fan in the assigned test room is not working.”** Keep the scenario identical for every participant.
- Open a stopwatch and the blank row for that participant in `sus-participant-data-template.csv`.
- Close any setup screens or guides that might teach the participant how to use the application.

Record the tested build and environment in the metadata table in section 10. If the environment changes during the study, pause and restart affected sessions on one consistent build, or clearly separate the runs.

## 4. Read these task instructions verbatim

Do not show participants the expected button names or the navigation path. Give them one task at a time.

**Task 1 — Register**

> You need to use the campus complaint system for the first time. Please create a student account using the test details provided to you. Stop when the application confirms that registration is complete or tells you the next required verification step.

Start the timer when the task page is shown. Stop when the registration flow reaches its success/verification confirmation. If the participant cannot proceed, record the elapsed time up to the stop and mark the task incomplete.

**Task 2 — Raise a complaint**

> You have noticed that the fan in your assigned test room is not working. Please report this problem through the system using the test location and category provided.

Start the timer when the task is shown. Stop when the application confirms submission and displays the complaint tracking identifier. Record the identifier only if it is a synthetic test ID; do not record participant personal information.

**Task 3 — Find the complaint status**

> Please find the complaint you just submitted and tell me its current status.

Start the timer when the task is shown. Stop when the participant finds the correct complaint and can identify its displayed status. Do not tell them which menu or page to open.

Use the same neutral response if the participant asks for help: **“Please do what you think is appropriate; I cannot guide you through the screen.”** Record each help request. If you must intervene to protect test data or recover a broken environment, mark the task as assisted and explain it in the observation field.

## 5. How to measure task time and errors

Use seconds, not approximate labels such as “fast” or “slow”.

- **Task time:** elapsed seconds from showing the instruction to successful completion. For an incomplete task, record seconds until the participant stops or the facilitator ends it; mark it incomplete in the observation note.
- **Error:** count an observable incorrect action that requires correction, such as a validation error caused by the participant, choosing the wrong navigation destination and backtracking, submitting an invalid value, or attempting an action that the system rejects. Count separate occurrences; do not count a single error repeatedly while the same message remains on screen.
- **Help request:** record each time the participant asks what to click, what a field means, or how to continue. Do not silently coach.
- **Stuck point:** write the screen/field/action where they hesitated or could not continue, using neutral wording. Do not interpret a pause as an error unless an incorrect action occurs.
- **Task completion:** mark Yes only when the stated stopping condition is reached without facilitator intervention. If intervention is required, mark No/Assisted and explain why.

Record observations immediately after each task. Use the same definitions for all participants.

## 6. Standard SUS questionnaire

After all three tasks, ask the participant to rate each statement based on their experience with CCMS. Use a five-point scale:

- **1** — Strongly disagree
- **2** — Disagree
- **3** — Neither agree nor disagree
- **4** — Agree
- **5** — Strongly agree

| No. | Statement | Response |
|---:|---|---:|
| 1 | I think that I would like to use this system frequently. | 1–5 |
| 2 | I found the system unnecessarily complex. | 1–5 |
| 3 | I thought the system was easy to use. | 1–5 |
| 4 | I think that I would need the support of a technical person to be able to use this system. | 1–5 |
| 5 | I found the various functions in this system were well integrated. | 1–5 |
| 6 | I thought there was too much inconsistency in this system. | 1–5 |
| 7 | I would imagine that most people would learn to use this system very quickly. | 1–5 |
| 8 | I found the system very cumbersome to use. | 1–5 |
| 9 | I felt very confident using the system. | 1–5 |
| 10 | I needed to learn a lot of things before I could get going with this system. | 1–5 |

Do not paraphrase the statements or change the scale between participants. Collect one answer per item. If an answer is missing, ask the participant once to complete it; do not guess an answer on their behalf.

## 7. SUS scoring — automatic

For each complete participant:

- Odd-numbered questions (1, 3, 5, 7, 9): contribution = answer − 1.
- Even-numbered questions (2, 4, 6, 8, 10): contribution = 5 − answer.
- Add all ten contributions and multiply by 2.5.

`SUS score = 2.5 × [ (Q1−1) + (5−Q2) + (Q3−1) + (5−Q4) + (Q5−1) + (5−Q6) + (Q7−1) + (5−Q8) + (Q9−1) + (5−Q10) ]`

Each participant's score is between 0 and 100. It is a SUS score, **not a percentage**. The scoring script applies this formula and reports the number of valid complete participants, each score, mean, median, minimum and maximum.

### Run the scoring script

After collecting actual responses, enter one row per participant in `docs/testing/sus-participant-data-template.csv`. Use Yes/No for the first-time and consent columns, integer seconds/error counts, and integer answers 1–5 in `q1` through `q10`.

From the repository root run:

```bash
python docs/testing/score_sus.py docs/testing/sus-participant-data-template.csv \
  --output docs/testing/sus-scores.csv
```

The script skips non-consenting, non-first-time or incomplete rows and explains why. It warns when fewer than five valid participants are available. Do not edit the calculated scores manually.

## 8. Google Forms setup (fastest collection method)

Create a Google Form titled **CCMS S5-32 Usability Study**. Configure it as follows:

1. Turn **off** “Collect email addresses”. Do not ask for names, student IDs, phone numbers or account passwords.
2. Add a required consent Yes/No question. Add a required first-time-user Yes/No eligibility question and an anonymous participant code (P01, P02, …).
3. Add task-result fields for each task: time in seconds, error count, completed Yes/No, help requests and a short stuck-point note.
4. Add ten required multiple-choice questions using the exact statements in section 6. Each must use the same choices 1, 2, 3, 4, 5 with labels from Strongly disagree to Strongly agree.
5. Do not require sign-in merely to limit responses; that could collect account identity. Instead, the facilitator should track the participant code and ensure only one response is entered for each session.
6. After each session, review the submitted response for missing fields. Export responses to CSV. Copy the anonymous fields into the repository template using headers `participant_code`, `first_time_user`, `consent`, `register_seconds`, `register_errors`, `register_complete`, `register_help_requests`, `register_stuck_point`, equivalent `raise_complaint_*` and `track_status_*` fields, and `q1`–`q10`.

Keep the Google Form response Sheet private to the project team. Commit only anonymised codes and responses approved for course submission. If a participant withdraws, remove their row and do not include it in the score summary.

## 9. Participant capture and results

The CSV template contains five empty participant rows and is the source of truth for the scorer. Do not replace blanks with assumed values. The results should contain:

- Number of eligible, consented, complete first-time participants (minimum five).
- Five or more anonymised SUS scores.
- Mean, median, minimum and maximum SUS score.
- Per-task completion and time results, with errors/help requests.
- Short themes describing where users got stuck, without identifying participants.
- Limitations (for example, small convenience sample, local test environment, or assisted tasks).

### Results summary — complete after sessions

| Measure | Actual result |
|---|---|
| Eligible first-time participants with complete SUS responses | **Not collected yet** |
| Participant SUS scores | **Not collected yet** |
| Mean SUS | **Not calculated — requires actual responses** |
| Median SUS | **Not calculated — requires actual responses** |
| Range (minimum–maximum) | **Not calculated — requires actual responses** |
| Task completion / time / error summaries | **Not collected yet** |
| Main observed usability issues | **Not collected yet** |

Do not report the above as a completed usability study until the participant sessions have happened and the scoring script has generated results.

## 10. Study metadata

| Field | Value |
|---|---|
| Study owner | Yash |
| Reviewer | Krish |
| Protocol | S5-32, three tasks + standard ten-question SUS |
| Target sample | At least five first-time students |
| Tested application commit | **Fill with the exact SHA used during sessions** |
| Environment / URL | **Fill with the exact local or staging environment used** |
| Database / seed state | **Fill with actual test database and seed details** |
| Session dates / timezone | **Fill with actual dates and IST timestamps** |
| Facilitator | **Fill with the actual facilitator** |
| Participant codes | P01–P05 or more; no direct identifiers |
| Consent / recording | **Fill with actual consent; recording requires separate consent** |
| Raw anonymised data file | `docs/testing/sus-participant-data-template.csv` after real responses are entered |
| Scored output | `docs/testing/sus-scores.csv` generated by the script |
| Limitations | **Fill after sessions; do not omit incomplete or assisted tasks** |

## 11. Evidence checklist

- [ ] At least five participants confirmed as first-time CCMS users.
- [ ] Consent obtained before each session; no personal identifiers included in the report.
- [ ] Same build, environment, task wording and test scenario used for every participant.
- [ ] All three task times, completion results, errors, help requests and stuck points recorded.
- [ ] Ten SUS responses recorded for every included participant.
- [ ] Scoring script run; output reviewed and retained.
- [ ] Mean, median, range, sample size and observed themes reported.
- [ ] Tested commit, environment, dates, facilitator and evidence path filled in.
- [ ] PDF export generated from the completed Markdown after results are real.
