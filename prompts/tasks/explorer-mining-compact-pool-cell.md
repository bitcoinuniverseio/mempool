# Mining page at 320 px: the pool logo lies over the block height

STATUS: open, fix with design
OWNER: design (stylesheet), feature (pull request and checks)
UPDATED: 2026-12-27T15:33:00Z
DONE: The accessibility check of release 278 (revision 52d3facb2) named one serious target size fault. It repeats in all 24 pictures of the Mining page at 320 px: eight data states, three themes, always the Height link of the second row. 768 and 1440 px are clean. On the built page the pool link starts at x 42 and is 131 px wide, while its cell starts at x 127 and is 46 px wide. The logo reaches out of its cell, over the Height column. Tapping Height still opens the right block.
NEXT: Design puts the tested rule into `frontend/src/app/components/blocks-list/blocks-list.component.scss` on `ux/round-4`. Feature opens one pull request and checks the real build. Test Mining and the dashboard at 320 px and wider: link and picture stay inside the pool cell, nothing crosses Height or the transaction count, the pool name stays available to screen readers and appears when a logo fails, long names fit, keyboard focus is visible, and the pool link opens the pool.
BLOCKER: None. This component is the same on main, so release 278 did not bring the fault. The accessibility check must not be told to ignore it. An isolated stylesheet on the same build gave no target size fault in six checks, before and after scrolling, in three themes: the link was 46 by 44 px, all 836 sampled points reached Height, and every tap opened the expected block.
REF: pull request 278, job 161169772411
