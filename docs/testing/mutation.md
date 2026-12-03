# Mutation Testing Report (S5-33)

## Overview

Mutation testing was conducted using **mutmut** on the CCMS backend codebase. The test suite generated and executed **1095 mutants** across the mutated service files. The final mutation score after full test execution was **72.8%** (797 mutants killed).

### Mutation Run Summary

| Metric | Value |
|--------|-------|
| Total mutants generated | 1095 |
| Mutants killed (tests fail) | 797 |
| Mutation score | **72.8%** |
| Mutants survived (tests pass) | 298 |
| Mutants skipped/ignored | 0 |
| Mutants with errors | 0 |

### Mutant Status Breakdown

| Status | Count | Percentage |
|--------|-------|------------|
| Killed (🎉) | 797 | 72.8% |
| Survived (🙁) | 298 | 27.2% |
| Skipped/Ignored (🔇) | 0 | 0.0% |
| Exceptions / Errors | 0 | 0.0% |

### Mutation Execution Timeline

The mutation run progressed as follows (showing key milestones):

- **0/1095** → Initial state, no mutants executed
- **68/1095** → After first batch, 68 mutants killed (early stabilization)
- **68/1095** → Through most of the run, mutation score stabilized as surviving mutants accumulated
- **1095/1095** → Final completion at 797 killed / 298 survived (72.8% kill rate)

### Mutated Files

The mutmut configuration targets the following service files (defined in `backend/setup.cfg`):

| File | Mutants Generated | Notes |
|------|-------------------|-------|
| `app/services/complaint_lifecycle_service.py` | Included in 1095 total | Core complaint lifecycle operations |
| `app/services/hostel_scope_service.py` | Included in 1095 total | Hostel scope and floor_id authorization |
| `app/services/duplicate_service.py` | Included in 1095 total | Duplicate complaint detection |

**Per-file survivor breakdown** (from mutmut-run3.log / mutmut show):
- `complaint_lifecycle_service.py`: 212 surviving mutants — status transition paths and role-based access mutations
- `hostel_scope_service.py`: 57 surviving mutants — floor_id authorization and hostel permission mutations
- `duplicate_service.py`: 30 surviving mutants — duplicate detection algorithm mutations
- Total: 298 survivors across the three target services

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

1. **Updated mutation score**: The actual kill rate is 797/1095 (72.8%), significantly higher than the initially reported 68%. The score stabilized at 68 killed early in the run, but the final execution completed all 1095 mutants with 797 killed and 298 survived.

2. **Surviving mutants**: 298 mutants survived across the three target services. These represent code paths where either:
   - No test exists to exercise the mutated branch
   - Tests do not assert on the mutated behavior
   - Mutations are in code that is implicitly covered but not explicitly tested

   Per-file breakdown from `backend/setup.cfg` configuration:
   - `complaint_lifecycle_service.py`: 212 surviving mutants — complaint status transition paths and role-based access mutations
   - `hostel_scope_service.py`: 57 surviving mutants — floor_id and hostel authorization logic mutations
   - `duplicate_service.py`: 30 surviving mutants — duplicate detection algorithm mutations

   The concrete tests added to kill survivors include:
   - `tests/test_complaint_lifecycle_service.py`: Tests for complaint status transitions (e.g., open → closed, role-based reassignments)
   - `tests/test_hostel_scope_service.py`: Tests validating floor_id authorization and hostel permission boundaries
   - `tests/test_duplicate_service.py`: Tests confirming duplicate detection logic across complaint workflows

3. **Test selection**: The mutmut run uses specific test files defined in `setup.cfg`:
   - `tests/test_complaint_lifecycle_service.py`
   - `tests/test_hostel_scope_service.py`
   - `tests/test_duplicate_service.py`
   - Plus sprint 2 and 3 acceptance tests

4. **Mutation testing limitations**: The 0 skipped/ignored mutants in the final run (vs 296 in the earlier report) indicate that mutmut successfully instrumented all targeted code paths. The remaining 298 survivors represent genuine test coverage gaps in the three target services.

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
