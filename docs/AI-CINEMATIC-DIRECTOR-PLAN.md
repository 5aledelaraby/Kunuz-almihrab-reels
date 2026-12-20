# AI Cinematic Director — Implementation Plan

## Goal

Upgrade Reels Studio from a stock-footage assembler into an AI-assisted cinematic production system. Preserve the existing Quran, recitation, timing, rendering quality gates, and Facebook publishing pipeline. Every Reel should have a distinct visual concept while maintaining the Kunuz Al Mihrab identity and a consistently premium cinematic standard.

## Non-negotiable constraints

- Never rewrite, paraphrase, translate, or regenerate Quran text. Keep the current Tanzil source and its validation unchanged.
- Do not alter recitation audio, word/ayah timing, or the existing synchronization logic.
- Keep the current Facebook publishing workflow and schedule unchanged.
- No automatic publishing of experimental renders. New engine runs in dry-run / preview mode until explicitly approved.
- Retain Mixkit as a stock source and Pixabay as an optional source. Do not remove either.
- Do not introduce decorative Islamic geometry, arabesque, patterned frames, or artificial ornamental overlays.
- Verify each asset's source and licence; record generated asset provider, model, prompt, job ID, and cost metadata.
- Never log API keys or other secrets.

## Target architecture

1. **Creative brief builder**
   - Input: selected passage identity, audio duration, target aspect ratio, brand rules, used-scene history.
   - Do not send Quran text or audio to an external generation provider unless separately reviewed and explicitly approved. The default prompt context is visual-only and does not include verse text.
   - Output: structured visual brief (mood, visual world, shot sequence, pacing, palette, camera motion, transitions, negative constraints).

2. **AI Creative Director**
   - Produces a deterministic, schema-validated shot plan with 3–6 shots.
   - Uses a broad visual taxonomy, not a fixed whitelist of nature categories.
   - Enforces variety between consecutive Reels and within a Reel (scene family, camera movement, shot scale, lighting, composition).
   - Treats the recitation duration as the master timeline; visuals adapt to it.

3. **Asset acquisition layer**
   - Stock adapter: current Mixkit registry + optional Pixabay.
   - AI video adapter: provider-neutral interface for text-to-video, image-to-video, and optional video extension.
   - First integration candidate: Runway Dev API, because it exposes multiple video model families through usage-based credits and publishes per-second prices. Benchmark against fal.ai before choosing a default model.
   - Provider adapters must support async job creation/polling, timeout, retry policy, cancellation where available, asset download, metadata capture, and spend accounting.
   - No provider is hard-coded into creative planning or rendering.

4. **Cinematic assembly engine**
   - Compose AI and stock shots using FFmpeg.
   - Add motion only where appropriate; avoid applying the same slow zoom to every shot.
   - Support shot-specific camera motion, reframing, speed ramps, match cuts, restrained dissolves, and audio-aware pacing.
   - Keep typography, verse display, verse number, and footer within current brand rules.
   - Do not add generated text inside video frames; all Quran typography remains rendered from the verified local text source.

5. **Quality and cost gates**
   - Validate 9:16, 1080x1920 target, frame rate, codec, audio format, loudness, true peak, duration, black frames, frozen frames, visual defects, and synchronization.
   - Add duplicate/perceptual-similarity checks across recent outputs.
   - Estimate and approve generation cost before submitting provider jobs.
   - Per-Reel budget cap, monthly cap, and maximum retry count are configuration values; fail closed if the estimate exceeds a cap or billing configuration is missing.
   - Failed/partial generations must not silently fall back to paid retries.

6. **Preview and rollout**
   - Generate five internal sample Reels with materially different visual directions.
   - Save a contact sheet, rendered previews, shot plan, provider/model metadata, and exact estimated/actual cost.
   - Compare visual quality, consistency, variety, render time, and cost.
   - Enable production use only after review; publishing remains the existing explicit workflow.

## Delivery phases

### Phase 0 — Baseline and safeguards
- Capture current output and quality-gate baseline.
- Map the existing render pipeline and state/log format.
- Add tests for dry-run isolation and unchanged publish behavior.
- No changes to scheduled workflow or publishing credentials.

### Phase 1 — Creative Director and shot-plan schema
- Define and validate a versioned JSON shot-plan schema.
- Add deterministic fallback planning when AI planning is unavailable.
- Add visual diversity scoring and recent-history exclusion.
- Unit-test plans without making external API calls.

### Phase 2 — Provider adapter and budget controls
- Implement one provider adapter behind a common interface.
- Start with Runway Dev as the first benchmark candidate; compare equivalent outputs and costs with fal.ai.
- Store credentials only in GitHub Actions secrets; never in repository files.
- Add dry-run estimates and explicit spend caps before live generation.

### Phase 3 — Hybrid cinematic renderer
- Integrate generated clips with licensed stock footage.
- Add shot-specific motion and transitions.
- Keep existing Arabic text rendering, audio, timing, and quality gates intact.
- Test generated footage for unwanted text, logos, watermarks, distorted architecture, and inappropriate imagery.

### Phase 4 — Five-Reel evaluation
- Render five distinct creative directions in dry-run mode.
- Produce a quality/cost report and preview contact sheet.
- Tune the director and renderer from measured results.

### Phase 5 — Controlled production rollout
- Only after owner approval, enable AI generation for a limited percentage of Reels.
- Keep a kill switch to revert to the current footage renderer.
- Monitor spend, failure rates, asset quality, duplication, and render duration.
- Do not change publishing schedule or auto-publish behavior as part of this rollout.

## Initial technical decisions

- Keep Node.js ES modules and the existing FFmpeg-based pipeline.
- Add a new isolated module area (for example, `tools/reels-studio/creative/`) for schemas, planning, providers, budget controls, and scoring.
- Add tests using mocked provider responses; regular CI must not spend money or call paid APIs.
- Keep generated media out of Git; use ephemeral workflow storage/artifacts with retention limits.
- Add a provider usage ledger to the existing run log without storing secrets or full sensitive request payloads.

## Acceptance criteria

- Five sample Reels are visually distinct and meet the agreed cinematic quality bar.
- No Quran text, audio, timing, or publishing regressions.
- No AI provider call occurs during ordinary tests.
- Every paid generation is estimated and checked against configured caps before submission.
- Every asset has traceable provenance and rights metadata.
- A one-switch fallback restores the current stock-footage path.
- No experimental output is published automatically.
