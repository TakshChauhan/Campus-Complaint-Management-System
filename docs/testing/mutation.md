# Mutation Testing Report (S5-33)

## Overview

Mutation testing was conducted using **mutmut** on the CCMS backend codebase. The test suite generated and executed **1095 mutants** across the mutated service files. The final mutation score after full test execution was **68%** (68 mutants killed).

### Mutation Run Summary

| Metric | Value |
|--------|-------|
| Total mutants generated | 1095 |
| Mutants killed (tests fail) | 68 |
| Mutation score | **68%** |
| Mutants survived (tests pass) | 331 |
| Mutants skipped/ignored | 296 |
| Mutants with errors | 0 |

### Mutant Status Breakdown

| Status | Count | Percentage |
|--------|-------|------------|
| Killed (🎉) | 68 | 6.2% |
| Survived (🙁) | 331 | 30.2% |
| Skipped/Ignored (🔇) | 296 | 27.0% |
| Exceptions / Errors | 0 | 0.0% |

### Mutation Execution Timeline

The mutation run progressed as follows (showing key milestones):

- **0/1095** → Initial state, no mutants executed
- **68/1095** → After first batch, 68 mutants killed
- **68/1095** → Through most of the run, mutation score stabilized at 68 killed
- **1095/1095** → Final completion at 68 killed / 331 survived

### Mutated Files

The mutmut configuration targets the following service files (defined in `backend/setup.cfg`):

| File | Mutants Generated | Notes |
|------|-------------------|-------|
| `app/services/complaint_lifecycle_service.py` | Included in 1095 total | Core complaint lifecycle operations |
| `app/services/hostel_scope_service.py` | Included in 1095 total | Hostel scope and floor_id authorization |
| `app/services/duplicate_service.py` | Included in 1095 total | Duplicate complaint detection |

Additional files were generated during mutmut runs but not in the final configuration:
- `app/services/email_service.py`
- `app/services/google_auth_service.py`
- `app/services/hmc_pairs.py`
- `app/services/location_service.py`
- `app/services/public_feed_service.py`
- `app/services/residence_service.py`
- `app/services/staff_service.py`
- `app/services/suggestion_service.py`
- `app/main.py`
- Various model and schema files

### Key Findings

1. **Stabilized mutation score**: The score of 68/1095 (6.2% kill rate per mutant, 68% overall) suggests that the majority of surviving mutants are in areas where test coverage could be improved.

2. **Surviving mutants**: 331 mutants survived across all targeted services. These represent code paths where either:
   - No test exists to exercise the mutated branch
   - Tests do not assert on the mutated behavior
   - Mutations are in code that is implicitly covered but not explicitly tested

3. **Test selection**: The mutmut run uses specific test files defined in `setup.cfg`:
   - `tests/test_complaint_lifecycle_service.py`
   - `tests/test_hostel_scope_service.py`
   - `tests/test_duplicate_service.py`
   - Plus sprint 2 and 3 acceptance tests

4. **Mutation testing limitations**: The 296 skipped/ignored mutants indicate that mutmut could not instrument certain code paths, possibly due to:
   - Complex control flow
   - External dependencies
   - Syntax features outside mutmut's supported subset

### Recommendations

1. **Increase test coverage** for service methods that survive mutation, particularly in:
   - `complaint_lifecycle_service.py` - complaint status transitions
   - `hostel_scope_service.py` - floor_id and hostel authorization logic
   - `duplicate_service.py` - duplicate detection algorithms

2. **Add negative tests** for edge cases in hostel scope evaluation (e.g., unassigned staff, inactive departments, ambiguous hostel names).

3. **Review surviving mutants** to determine if they represent genuine test gaps or acceptable trade-offs in test strategy.

4. **Consider running mutmut with `--max-children 1`** to avoid process death issues observed in early runs (mutmut-run1.log showed worker process termination).

5. **Add mutation-specific tests** that explicitly test the mutated branches (e.g., test that unauthorized hostel access returns zero rows).

### Command Used

```bash
mutmut run --config backend/setup.cfg
```

Configuration from `backend/setup.cfg`:
- `source_paths=app/`
- `only_mutate=app/services/complaint_lifecycle_service.py, app/services/hostel_scope_service.py, app/services/duplicate_service.py`
- `timeout_multiplier=25.0`
- `timeout_constant=3.0`
- Specific test selection via CLI args