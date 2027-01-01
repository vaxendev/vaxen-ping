# First endpoint screen: design

## Problem

Without endpoints, Dashboard, Endpoints and Monitoring show one grey line and a button at the top of an empty page. The header repeats the action or offers a check that cannot run.

## Goal

A developer who opens the app for the first time sees one clear next step: add an endpoint.

## Approaches

| Approach | Decision | Reason |
| --- | --- | --- |
| One centred invitation with the brand mark on a signal line | **Chosen** | One action, and it belongs to this product |
| The normal page layout filled with zeros | Rejected | Cold and crowded, and the action gets lost |
| Sample data | Rejected | Can be mistaken for real results |

## Design

**Screen.** `FirstEndpoint` fills the space below the header on all three pages. The mark from the logo sits on a thin line that runs to both edges of the panel, like a single ping on a flat signal. Below it are a heading, one sentence for the page and the Add Endpoint button.

**Motion.** The line is drawn once from left to right in under a second. Text and button do not wait for it. With reduced motion, everything is there at once.

**One main action.** When the list has loaded and is empty, the header hides Check now and Add Endpoint. Search and refresh stay. Monitoring hides its status bar too, unless the last refresh failed.

**Switches.** Switches use the neutral color: when on, white with a dark thumb in the dark theme and dark with a white thumb in the light theme. When off, the track is grey and the thumb is white in both themes.

## Out of scope

Logs, filters without results, "Endpoint not found" and the steps of the Add Endpoint form.
