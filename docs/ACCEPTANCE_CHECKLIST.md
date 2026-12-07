# Safar 2.0 acceptance checklist

Tick each line by hand before the demo. The last column says how the line was checked so far.

Test accounts only. Never use a real password.

## Core

| Check | Expected | Checked so far |
|---|---|---|
| Open the home page | Map of Pakistan with place dots, a destination card and the main menu | Live site, by eye |
| Explore places | Cards load, search and filters work, empty and error states show | Live data, local browser |
| Plan a trip (Lahore, 2 days) | A plan with 3 to 4 stops a day and a budget marked as an estimate | Local browser, 138 unit tests |
| Open the trip | Day tabs, stops with times, Directions link, Move to another day, budget | Local browser |
| Remove a stop and add a place | The day updates and the order stays sensible | Unit tests |

## Route planner

| Check | Expected | Checked so far |
|---|---|---|
| Suggest best order (3 or more stops) | New order, total km and minutes, label "Road estimate" | Local browser, real road server |
| Lock a stop, move another, Recalculate | The locked stop keeps its place | Local browser |
| Use this order | The trip saves the new order | Local browser |
| Road server down | Label changes to "Straight-line estimate" and the map line is dotted | Local browser, road server turned off on purpose |

## Live trip and SOS

| Check | Expected | Checked so far |
|---|---|---|
| Start a trip and start tracking | Next stop, distance and time marked as estimates | Local browser, fake GPS position |
| Demo walk | The app moves along the stops without real GPS | By hand only |
| Share live location | A link that stops working by itself | By hand only |
| Prepare SOS message | WhatsApp link per contact, with name and map link | Local browser |
| Emergency numbers | 15, 1122, 115, 16, 130 shown | Local browser |

## Offline

| Check | Expected | Checked so far |
|---|---|---|
| Open a trip, start tracking, go offline, open /offline | Saved itinerary, emergency numbers, contacts and help message show | Local browser |
| Open /trips, /live, /plan, /groups offline | Each goes to /offline | Local browser |
| Sign out | Saved trips, contacts and location are removed from the device | Local browser |
| Help message offline | States the saved location is not live GPS | Local browser |

## Groups

| Check | Expected | Checked so far |
|---|---|---|
| Create a group and an invite link | Link shown once, with a chosen lifetime | Local browser |
| Join from a second account | The group opens with two members | Local browser |
| Suggest, vote, approve into a day, reject | Only the organiser can approve or reject | Local browser |
| Link turned off | The link is refused with a clear message | Local browser |
| Link expired | The link is refused | Unit test only (the shortest lifetime is 1 hour) |
| Non-member opens the group | "Group not found" | Local browser |

## Language

| Check | Expected | Checked so far |
|---|---|---|
| Switch to Urdu on a phone-size screen | Right-to-left layout, no sideways scrolling, all menus in Urdu | Local browser, 14 pages |
| Trip in progress button | Hidden on Home and trip pages so it never covers a route card | Local browser, English and Urdu |
| Place names, trip titles and tips | Stay in English | Known limit |
| Urdu wording | Read by a native speaker | Not done |

## Admin

| Check | Expected | Checked so far |
|---|---|---|
| Admin page | Counts, users, places, destination notices | Local browser |
| Add a destination notice | It shows in the risk panel with its source and date | Local browser |
| Normal user opens admin API | Refused | Local browser |

## AI

| Check | Expected | Checked so far |
|---|---|---|
| Planner order | OpenRouter, then OpenAI, then the standard planner | Automated tests |
| Chat order | OpenAI, then OpenRouter, then an "assistant unavailable" message | Automated tests |
| A provider has no key | It is skipped | Automated tests |
| A provider is slow, fails or returns bad output | The next provider answers | Automated tests |
| Both providers fail | Trips use the standard planner, chat shows a clear message | Local browser, wrong keys on purpose |
| More than 3 OpenRouter models set | Only the first 3 are sent and a warning is logged | Automated test |
| Daily limit (10 per person, 45 in total) | Reached limit shows a clear message. A failed call does not count | Automated tests |
| OpenRouter says its limit is reached | That provider pauses for 15 minutes | Automated test |
| AI status | Lists providers and models for planner and chat, never keys | Automated test |
| Real planning and chat on the live site | A valid plan that differs from the standard planner, and a plain answer | Not done yet. Run `python -m scripts.check_openrouter` with your key, then try a trip |

## Release

| Check | Expected | Checked so far |
|---|---|---|
| /health and /health/ready on the API | ok and ready | Live |
| /sw.js header | Cache-Control: no-cache | Live |
| /join/abc and /offline open directly | The app loads, not a 404 | Live |
