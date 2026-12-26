# Changelog

All notable changes to Dithered. Generated from conventional commits with `git cliff -o CHANGELOG.md`.

## [0.2.0] - 2026-12-26

### Features

- Expand page authoring and design library
- **app:** Serve the studio as a local web app
- Remove slides and pitch deck feature
- **core:** Add canonical studio state engine and protocol
- **server:** Add unified HTTP, WebSocket, and headless render server
- **mcp:** Replace legacy bridge with modular stdio and Streamable HTTP MCP server
- **cli:** Add dithered CLI with full MCP parity and unified serve entry
- **install:** Add one-line shell and PowerShell CLI installers with tests and guards
- **web:** Let the logo reach the edges of wide and tall formats
- **web:** Match the browser colour to the chosen theme
- **web:** Fit the studio to every window size with drawers, touch sizes, and safe areas
- **repo:** Remove presets from the studio, CLI, MCP, and REST
- **core:** Blend a loaded image into any procedural pattern
- **server:** Load an image into the active pattern from the CLI, MCP, and REST
- **web:** Blend images into the active pattern and add image controls on every pattern
- **web:** Use native dialogs, popovers, and details for menus, tooltips, overlays, and sections
- **web:** Add a helper for arrow key movement in lists and grids
- **web:** Add landmarks, visible focus, roving groups, export progress, and scalable text
- **web:** Show an error screen with Reload when the studio cannot draw

### Fixes

- **web:** Paint dirty WebGL frames while unfocused
- **core:** Harden landing rendering, media SSRF checks, and input validation
- **server:** Add host/origin/content-type guards, atomic state pushes, and process cleanup
- **web:** Resolve studio sync, bridge, media, inspector, keyboard, layout, and undo defects
- **server:** Handle EPERM fallback when terminating exiting Chrome process groups
- **web:** Batch thumbnail WebGL renders across frames and retry bridge after health probe
- **web:** Give the mode switcher its full width
- **mcp:** Keep relative save paths inside the output directory
- **mcp:** Match avatar previews to the saved aspect and point load\_logo at set\_design
- **server:** Restart the request timeout when another tab takes over
- **web:** Back off reconnects to 30 seconds and open one socket per page
- **web:** Keep the palette when an image has fewer than two colours
- **core:** Center dither thresholds and guard shader math domains
- **core:** Repeat flow dither exactly at the loop boundary
- **core:** Keep aurora bands across portrait formats
- **core:** Keep logo shading at every tone and join thin halos
- **core:** Fit embeds to the GPU limits and switch the pointer off in a collapsed canvas
- **web:** Rebuild WebGL state after a lost context, free GPU objects, and offer Retry
- **web:** Report exports above the GPU limits and release the export canvas
- **core:** Reject non-finite embed sizes and escape comment ends in inline data
- **core:** Recover embeds from failed or lost graphics and draw only when the picture changes
- **core:** Keep decoded sizes finite, normalize colours and palette shift, and write URL-safe hashes
- **core:** Keep the logo and image fit through presets and variations
- **web:** Count one undo step per edited parameter, load pasted share links, and offer Undo after Reset
- **web:** Share the keyboard with focused controls and menus and name undo keys per platform
- **web:** Commit custom sizes on Enter or blur and wait for a picture before using the image pattern
- **core:** Give SVG media an explicit size so it renders at full size
- **core:** Switch the logo off in both modes when it is cleared
- **web:** Keep the newest image and logo, close replaced bitmaps, and check saved logos
- **web:** Decode SVG files at full size and large images once
- **web:** Hide the drop overlay after every drop or cancel and accept SVG in both pickers
- **web:** Keep the media of a running video export
- **web:** Cancel failed video exports, check the encoder first, and report every export failure
- **web:** Restart the toast timer with every toast
- **web:** Keep the phase through speed changes and pauses and end touch effects on release
- **web:** Keep a press on a drawer backdrop from reaching the page behind
- **core:** Keep a shared design whose mode is empty
- **core:** Keep the example designs complete without presets
- **web:** Open a long-press menu after the touch ends so its release cannot close it
- **web:** Move menu focus only when the pointer moves
- **web:** Let hover and clicks pass through a visible tooltip
- **web:** Reopen a tooltip when the pointer returns right after a click closes it
- **web:** Keep the whole focus ring visible next to pressed controls and at scroll edges
- **web:** Keep the canvas column still when a sticky toolbar control takes focus
- **web:** Drop the undo step when a grouped edit returns to its start
- **web:** Decode a synced image again after a failed attempt
- **server:** Warn when a malformed saved image or logo is dropped
- **core:** Report bad download limits and oversized MCP bodies as invalid input

### Performance

- **icons:** Import hugeicons per icon instead of root barrel
- **web:** Repaint only visible thumbnails whose still image changed

### Refactors

- **core:** Extract pure art engine into modular src/core modules
- **core:** Modularize landing and composition engine under src/core/landing
- **web:** Split stylesheets into cohesive src/web/styles modules
- **web:** Restructure browser studio into modular src/web architecture
- **web:** Remove Landing mode from the studio
- **web:** Remove Landing styles and document image embedding
- **cli:** Remove Landing commands and MCP tools
- **server:** Remove Landing routes, renders, and asset inlining
- **core:** Remove Landing state, operations, and undo target
- **web:** Replace the hand-written stylesheets with Tailwind utilities and theme tokens
- **repo:** Decode external data with Effect Schema and throw tagged errors
- **core:** Drop unused option types and map error tags in one table

### Documentation

- Rewrite README and add AGENTS guidelines
- **repo:** Describe the two studio modes
- **repo:** State the studio styling rule
- **repo:** State the browser support policy, layer rules, and browser suite setup
- **readme:** Rewrite around the studio, CLI, MCP, and REST with a recorded demo

### Tests

- **e2e:** Add headless Chromium, CLI, and MCP end-to-end suites
- **repo:** Add security, reliability, browser, CLI, and guard regression suites
- **server:** Wait for the detached capture process group to exit
- **e2e:** Render the shared shader and an embed page in Chromium
- **e2e:** Cover context loss, GPU cleanup, uniform caching, and export limits
- **e2e:** Cover embed startup, recovery, scheduling, removal, and touch release
- **e2e:** Ignore draws on a lost context and time held steps from the first draw
- **e2e:** Wait for the first draw before reading embed uniforms
- **e2e:** Cover undo, shortcuts, share links, custom sizes, and image selection in the studio
- **e2e:** Cover drops, SVG sizing, logo removal, saved logos, and media changes during export
- **e2e:** Cover studio exports, toasts, stage motion, and thumbnail repaints
- **e2e:** Cover contrast, theme switching, reduced motion, and forced colours
- **e2e:** Cover layout, drawers, touch sizes, safe areas, layers, and motion
- **e2e:** Give the dither sweep a minute on a busy machine
- **repo:** Cover malformed data at every boundary and state the decoding rule
- **e2e:** Wait for stage and thumbnail state instead of fixed delays
- **e2e:** Cover blended pixels, transparency, embeds, and the image panel
- **e2e:** Cover menus, tooltips, the agent dialog, touch controls, and sections
- **e2e:** Cover focus, landmarks, unavailable controls, and doubled text
- **e2e:** Cover focus rings beside pressed controls, in low windows, and in drawer headers
- **e2e:** Cover toolbar use in a scrolled canvas column and focus at phone height
- **e2e:** Wait for the drawer layout before opening it from the keyboard
- **e2e:** Hold every built asset at 500,000 bytes
- **e2e:** Slow the pane transition while Focus is checked midway

### Build and CI

- Remove GitHub Actions workflows
- Migrate to Node 22, pnpm, Biome, Vitest, ast-grep, and guards
- **web:** Add Tailwind CSS v4

### Chores

- **ui:** Fit the studio to phones and plain copy
- Prune artifacts, add MIT license, and remove Bun lockfile
- **guards:** Remove legacy UI ratchet exemptions and fix gate lint
- **guards:** Tighten comment, unsafe-pattern, supply-chain, TypeScript, and Biome gates
- **repo:** Drop css-tree and parse5
