# PaperSign implementation blueprint

## Product principles

1. **Local first:** document bytes remain on the user's device by default.
2. **No account gate for basic signing:** opening, previewing, signing, and exporting remain available without registration.
3. **Explicit network boundaries:** document processing must not transmit PDF or signature data. Future cloud features require clear disclosure and affirmative user action.
4. **Honest signature language:** a handwritten or imported signature image is a visual mark, not a cryptographic digital signature.
5. **Progressive freemium:** future paid features must not compromise basic local signing.
6. **No silent persistence:** do not persist original PDFs or signature assets by default.

## Validated baseline: v0.2

v0.2 provides local PDF selection and validation, multi-page preview, page navigation, zoom, signature drawing, multiple placements, drag/resize, individual removal, and local export to a separate PDF. The product owner completed local typecheck, lint, unit test, production build, and manual acceptance checks for a three-page PDF and rotated page.

## Active milestone: v0.3 Usability and Performance

The approved requirements are defined in [V0.3_SPECIFICATION.md](V0.3_SPECIFICATION.md). All items are in scope:

1. **Performance:** lazy page acquisition/rendering, bounded concurrency, render cancellation, canvas/resource cleanup, loading states, and PDF code splitting.
2. **Placement:** selection, alignment guides, stable zoom geometry, keyboard movement, accessible resizing, intentional drag thresholds, and boundary enforcement.
3. **Workflow:** selected-page navigation, previous/next controls, reusable active signature, placement review, per-placement navigation, and confirmed clear-all.
4. **Signature studio:** pen color and thickness, local PNG/JPEG import, safe transparent PNG margin trimming, and per-placement signature asset identity.
5. **Export:** progress, source integrity, rotation and mixed page dimensions, safe filenames, cleanup, and controlled handling of malformed/encrypted/oversized PDFs.
6. **Interface:** clear empty states, first-use guidance, responsive layouts, keyboard and screen-reader support, consistent feedback, and reduced-motion support.
7. **Quality:** unit, PDF-service, Playwright browser, privacy, performance, and manual acceptance tests.

No v0.3 feature is complete until its behavior is implemented and validated. The release remains at v0.2.0 until the full v0.3 definition of done is met.

## Architecture boundaries

- **UI:** React components and feature-focused modules.
- **PDF rendering:** PDF.js, with page lifecycle and rendering isolated from editing/export logic.
- **PDF operations:** pdf-lib for embedding signature image assets into original PDF pages.
- **Signature capture:** signature_pad for drawn signatures; imported images use a validated local image pipeline.
- **Placement model:** normalized page-relative geometry, independent of display zoom; each placement retains the signature asset it references.
- **Local persistence:** no default persistence of PDF bytes or signature assets. Any future opt-in local profile must be explicit and removable.
- **Validation:** treat PDFs and images as untrusted input; handle malformed, encrypted, unsupported, and oversized files with controlled errors.
- **Backend:** no backend or document upload is required for core signing.

## Resource lifecycle

- Acquire PDF page proxies as needed rather than eagerly fetching every page.
- Keep render concurrency bounded.
- Cancel obsolete PDF.js render tasks on zoom changes, document replacement, or page deactivation.
- Release canvas backing stores for pages outside the active render window while retaining lightweight page layout placeholders and placement metadata.
- Destroy replaced PDF.js document/loading-task resources.
- Revoke object URLs and release temporary export buffers when safe.
- Avoid logging document contents, signature assets, or personal data.

## Security and privacy requirements

- PDF parsing, rendering, signature drawing/import, embedding, and export remain local.
- Do not send document bytes or signature assets to telemetry, analytics, or remote endpoints.
- Do not persist source PDF bytes by default.
- Validate imported image formats and size before decoding.
- Never claim cryptographic signing, signer identity verification, or tamper-evident audit evidence for visual signature placement.
- Explain any future network transmission before it occurs and require affirmative action.

## Engineering and release gates

Run all of the following on the v0.3 branch and again before release:

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run test:e2e`
- `npm run build`

Automated tests must cover coordinate geometry, zoom/rotation, mixed page sizes, signature assets, export behavior, and failure states. Playwright must cover the core workflow, keyboard use, mobile layout, large-document behavior, and download. Manual acceptance must cover multi-page, large, rotated, mixed-size, PNG-signature, JPEG-signature, corrupted, and encrypted/password-protected PDFs.

The complete release definition of done is in [V0.3_SPECIFICATION.md](V0.3_SPECIFICATION.md).
