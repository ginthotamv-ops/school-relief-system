SCHOOL TIMETABLE SYSTEM — V3 PERFORMANCE UPDATE
Based on the supplied Grade Groups V2 files.

INSTALLATION
1. Download a current system backup and keep a copy of your existing HTML/JS files.
2. Deploy index.html and timetable_parallel_medium.js together, initially to a test copy.
3. Keep your original logo files, hosting configuration, and Firebase configuration unchanged.
4. Hard refresh the browser (Ctrl+Shift+R). The script URL has a new cache version.
5. Test teacher editing, grade-group editing, timetable editing/generation, relief generation,
   printing, WhatsApp, backup/restore and synchronization in two browser sessions.
6. Do not deploy to the live school database until those checks pass. A copy of the website
   alone still points to the original Firebase project; use an isolated test Firebase project
   and authorized test data if testing changes that write to the database.

CHANGES
- Atomic Firebase update of changed top-level payload sections, rather than full root set.
  An initial write without a known baseline sends all managed sections. Array sections
  still write as a whole; simultaneous edits to the same section are not conflict-resolved.
- Removed duplicate full-refresh table calls and extra quota rendering.
- Batch DOM row creation for classes, teachers, and curriculum.
- Fresh workload index for teacher list and relief generation (no persistent stale index).
- Cache allocation backup parsing for read-only curriculum renders.
- Avoid repeating empty-teacher retry timer; refresh relief teacher data on cloud snapshots.
- Show cloud save status; retain confirmed cloud save behavior on assignment/group edits.
- Wait for save confirmation before backup restore reloads the page.
- Diagnostic console: timetablePerformance.report() and timetablePerformance.clear().

VALIDATION
Node syntax check and isolated mock tests included. Synthetic benchmark measures workload
computation only; not end-to-end speed. Live browser/Firebase and multi-user tests not run.
No worker migration or full lazy-rendering architecture included. Network acknowledgement
can still take time, and local backup is still a full payload. Existing scheduling and relief
priority algorithms have not been deliberately changed; full behavioral regression testing
is still required. Grade group migration behavior remains V2 overlapping-group mapping.
