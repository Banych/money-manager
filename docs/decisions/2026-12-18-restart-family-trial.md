# Restart the family trial from 2026-12-20

Date: 2026-12-18. Decided by Vlad. Milestone 2 of `docs/family-plan.md`.

## Context

The trial started on 2026-12-06 and was to run four weeks, to 2027-01-02
(Lisbon time). Its success test needs an entry from each partner in each of
the four weeks. By 2026-12-18, the end of week 2, the family had not really
started logging, so a run on 2027-01-03 could only fail.

## Decision

Restart the trial from Sunday 2026-12-20: four 7-day weeks from midnight
Lisbon time, Dec 20–26, Dec 27 – Jan 2, Jan 3–9 and Jan 10–16. The success
test runs on 2027-01-17 or later as
`scripts/success-test.sh --start 2026-12-20 --tz Europe/Lisbon`. The
milestone "Family M2: trial" is due 2027-01-16.

At the same time, find out what kept the partners from logging and fix that
first (separate work).

## Consequences

- Entries logged before 2026-12-20, the Revolut import and the dry run's
  included, fall outside the trial weeks, so week 1 no longer needs reading
  around the import.
- The script takes the start as an argument; no code changed.
