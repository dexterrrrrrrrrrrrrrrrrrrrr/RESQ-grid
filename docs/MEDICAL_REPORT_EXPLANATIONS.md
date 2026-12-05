# Medical report explanations

Implemented on 1 December 2026 in Citizen → Health records (`/citizen/records`). A registered citizen account is required; guest SOS remains available independently.

## Workflow

1. Upload an English PDF, PNG/JPEG or UTF-8 text lab report, or paste report text.
2. Review the extracted text against the original, correcting decimal points, units and reference ranges. Remove unnecessary identifiers.
3. Explicitly consent to local AI processing. Saving is a separate choice, off by default.
4. Read the explanation cards, exact source quotes, printed-range comparisons, clinician questions and MedlinePlus links.
5. Optionally save, reopen or delete the reviewed text and explanation in the same account.

Limits: nonempty files up to 5 MB, PDF up to 5 pages, image/render size up to 12 megapixels, reviewed text 30–12,000 characters and at most 20 extracted findings. Narrative and imaging reports are outside this feature. iPhone HEIC files must first be exported as JPEG. This is an explanatory aid, not diagnosis, treatment selection or automated emergency triage.

## Implementation

PDF.js extracts text in the browser. Pages with little extractable text fall back to canvas rendering and Tesseract OCR; images use Tesseract directly. Worker, WebAssembly and English language files come from installed npm packages and are served by this app, without a third-party OCR endpoint. The normal build/start scripts prepare those ignored generated assets. Libraries load only when needed.

Only reviewed text is sent to the authenticated API. The server calls the existing loopback-only Ollama service using `nemotron-3-nano:4b` by default. Run `npm run ai:setup` if the model is absent. No paid model or cloud AI endpoint is required. Requests are bounded to one active report analysis per server and limited per account. Model failure or invalid evidence returns an explicit error and preserves the user's reviewed text.

The model extracts structured lab rows rather than composing clinical advice. Shared Zod schemas bound inputs and outputs. Server checks require quoted evidence to occur in the source, require every extracted field in that quote, verify result association/order, and reject duplicate findings and free-form extra fields. Only an explicit two-sided numeric reference range with a recognized unit is compared. Missing, one-sided, population-labelled, unknown-unit or otherwise ambiguous entries are marked for manual review. Unit recognition cannot establish that the original report or OCR is correct.

Short test descriptions and clinician questions are controlled application content with links to official MedlinePlus pages. Unknown tests receive a generic explanation stating that a test-specific meaning is unavailable. The model cannot prescribe, diagnose, dispatch or change patient care. Verification is evidence checking, not clinical validation; omitted findings and OCR errors remain possible.

## Privacy and persistence

Original files remain browser-local and are not saved. Without the save option, the API returns an explanation without inserting a report record. With saving enabled, reviewed text and validated analysis are stored in PostgreSQL under the authenticated citizen's user ID. List responses expose only that account's titles, IDs and timestamps; reads and deletes also check ownership. Other accounts receive 404. Staff and anonymous accounts cannot use this feature. Requests use the existing session and trusted-origin protections.

Saved reports are not end-to-end encrypted. Anyone administering the Mac/database may access them. Reports and analysis responses are excluded from the existing offline account store and service-worker response cache. OCR language caching is disabled. These controls are not a certification of regulatory compliance. The current installation remains private to this Mac.

Cancel stops browser work/waiting. A server request already received can still finish, including an explicitly requested save; the UI tells users to refresh saved reports before retrying. No original file is sent to the model.

## Verification

- Native Chrome: a synthetic text PDF was read correctly; a synthetic PNG was recognized using the locally served OCR engine and language files. Review, consent, actual local-model analysis, optional save, finding cards and quoted evidence were observed in the citizen portal.
- The PNG test produced an OCR unit error (`x10^9/L` became `x10"9/L`). It was corrected during the required review step; a regression test now ensures unknown/damaged units are not automatically compared.
- `npm run verify:reports` uses synthetic lab text and actual local Nemotron inference through the website/API/database. It checks consent rejection, authentication, staff denial, saved list/reopen/delete, cross-account denial and unsaved analysis leaving zero stored records. Its fixture accounts are cleaned up.
- Unit tests cover missing/ambiguous ranges, inclusive boundaries, invented fields/evidence, reference numbers misread as results, OCR-damaged units and injected conclusions.
- Browser evidence covers a text PDF and PNG on this Mac. Scanned PDF fallback, iPhone/HEIC conversion, arbitrary report layouts, handwriting and multilingual reports are not verified. This is not a clinically validated interpretation system.

Reference-range guidance follows [MedlinePlus: How to understand your lab results](https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/): ranges differ by laboratory and context, and comparison alone does not establish health or disease.
