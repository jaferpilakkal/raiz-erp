#!/bin/bash
# Pictures of the HR portal on the fictional October 2027 of its drawing, at 1440 x 900, 375 x 812 and 1536 x 600: the
# same people and figures, with the app's clock set to the drawing's days. LOCAL database only, freshly reset; the app
# must be built. GitHub runs it for a commit pushed to shots/hr<anything> (.github/workflows/captures.yml).
set -eu
NODE_OPTIONS="--require ./docs/ui-audit/tools/clock.cjs" pnpm exec tsx --env-file=.env.local docs/ui-audit/tools/hr.ts "${1:-captures-hr}"
