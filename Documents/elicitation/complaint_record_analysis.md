# Complaint Record Analysis — CCMS

## 1. Dataset
Source: ml/data/complaints/Google_Form_Data.csv
Records analysed: 84
Fields: TITLE, DESCRIPTION, LOCATION, COMMITTEE

Important: The inspected file contains complaint records, not questionnaire responses. Therefore, these results must not be presented as Google Form survey-response statistics.

## 2. Committee Distribution

| Committee label | Records | Percentage |
|---|---:|---:|
| HMC (Hostel Management Committee) | 45 | 53.6% |
| TECH (Technical Support) | 15 | 17.9% |
| CMC (Cafeteria Management Committee) | 14 | 16.7% |
| CMC (Canteen Management Committee) | 2 | 2.4% |
| Unassigned | 8 | 9.5% |
| Total | 84 | 100% |

The two CMC labels may represent a naming inconsistency. They are kept separate in the raw distribution pending confirmation.

## 3. Location Observations
B304 is the most frequent location label, appearing in 4 records. Other recurring labels include Shine star and B top (3 records each).

Location values are not standardised, so similar-looking labels may refer to the same or different places.

## 4. Data Quality
- Missing titles: 0
- Missing descriptions: 0
- Missing locations: 1
- Missing committee assignments: 8

## 5. Findings
- HMC is the most frequently assigned committee in this dataset.
- Technical Support and cafeteria-related complaints are also represented.
- Missing committee assignments indicate a need for reliable department/category mapping.
- Location naming should be standardised to improve filtering and analytics.

## 6. Limitations
- The file contains 84 complaint records, not verified survey responses.
- No questionnaire questions or respondent-level survey answers were present in the inspected CSV.
- These counts describe this dataset only; they do not establish campus-wide complaint rates or student opinions.
- Interview and hostel-register evidence are not included in this analysis.

## 7. Requirements Implications
- Provide department/committee-based complaint routing.
- Validate or flag missing department assignments.
- Standardise location values.
- Provide authorised filtering and analytics by department and location.
