# SUS source-data audit — S5-32

**Audit date:** 2 December 2026  
**Purpose:** Establish whether the uploaded project files contain actual SUS participant responses.

## Finding

The uploaded `CCMS_Final_Clean (1).zip` contains no file named for SUS, usability testing, questionnaire responses or participant results. The only survey CSV in the bundle is:

`ml/data/complaints/Google_Form_Data.csv`

Its four columns are:

- `TITLE`
- `DESCRIPTION`
- `LOCATION`
- `COMMITTEE`

This is complaint-elicitation data. It contains no participant code, first-time-user screening, task durations, observed errors, or ten SUS responses. It therefore cannot support an SUS score.

## What must be collected

At least five first-time student users must each complete the three S5-32 tasks (register, raise complaint, find status) and answer all ten SUS statements. The facilitator must record anonymised task times, errors, help requests and stuck points. The protocol is in `docs/testing/usability.md`; the data schema is `docs/testing/sus-participant-data-template.csv`; the scoring tool is `docs/testing/score_sus.py`.

## Integrity statement

No synthetic participant answers, guessed task times or fabricated SUS scores have been inserted. The study results remain pending until actual sessions take place. This audit is included so a reviewer can distinguish the existing complaint survey from the separate usability study required by S5-32.
