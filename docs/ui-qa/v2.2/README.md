# Opportunity Compass V2.2 visual QA

[Desktop before and after](desktop-before-after.webp) · [Mobile before and after](mobile-before-after.webp) · [Additional desktop sections](desktop-lower-sections.webp)

The images show the running baseline at commit `462df1c` and the V2.2 production build in Chromium. Desktop captures use 1440 × 1000 and mobile captures use 390 × 1000 CSS pixels. Both browser sessions use the built-in fictional Maya profile. The nine layouts include the Adventure Map picker and its route view as separate states. The additional captures show Side Quests, the Passport editor and demo placement, and the Organizer support-measure grid.

The responsive sweep includes 375, 390, 768, 1024, 1280, 1440, and 1920 CSS pixels in English, Simplified Chinese, and Spanish. The visual pass checks layout, wrapping, visual hierarchy, and room for artwork. The Playwright suite separately exercises the keyboard path, dialog and accordion states, and file upload.
