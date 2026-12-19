# Quillscan

**An institutional & enterprise English writing review workspace.** Run a trained AI classifier (plus optional Hugging Face neural scoring), inspect paragraph heatmaps, check exact and paraphrase overlap against OpenAlex, CrossRef, arXiv, Wikipedia, and local/batch sources, verify cited DOIs/references, and run anti-evasion forensics and PII pre-flight scans.

> Experimental research software. A model score cannot establish who wrote a document. Discuss the evidence with the author. Never use a score alone to grade, discipline, hire or reject someone. Quillscan is independent of Turnitin.

## Start here

Use Node.js 22+ (or 24) for local preview and serverless APIs. No API key or database is required.

~~~sh
npm install --omit=optional
npm test
npm start
~~~

Open [localhost on port 8080](http://127.0.0.1:8080). `npm start` builds `dist/` and starts the local Node server (`server.mjs`), serving both the browser app and `/api/similarity` (OpenAlex + Wikipedia) and `/api/ai-detect`. Optionally set `HF_TOKEN` in `.env` (or Vercel Environment Variables) to enable Hugging Face transformer scoring alongside the local `QS-EN-2.0` classifier. For static-only hosting without serverless APIs, uncheck the online toggles in the Analyzer. Use a current Chromium browser.

## Review a submission

1. Paste English prose or drag in PDF, DOCX, TXT or Markdown. Use **Try sample** for a complete example.
2. Check the extracted text. Choose whether to skip paired double quotations and the bibliography. Inspect PDF columns and reading order before relying on results.
3. Optionally add up to ten reference documents or enable peer comparison for multiple submissions. Use only material you have permission to compare.
4. Select **Analyze writing**. For batches, use the report selector to move between documents. The CSV includes all successful reports.
5. Inspect model sections, source matches and writing highlights independently. Click a sentence for evidence and comments. Record your conclusion in **Notes**.
6. Select **Save** after changes to keep a local copy. Use **Print / PDF** and your browser's Save as PDF destination for an annotated report. JSON includes reviewed text, metadata, source excerpts and notes.

| Channel | What it measures | Interpretation |
| --- | --- | --- |
| AI style index | Regularized logistic regression using 93 features | Higher values resemble the machine examples more closely. The index is uncalibrated. |
| Overlap | 5, 8 or 12 successive words shared with provided material | Combined word coverage counts each word once. References can overlap. |
| Writing patterns | Repeated openings, stock phrases, similar sentence lengths and long sentences | Inspect the highlighted sentences for context. Ordinary writing often matches. |
| Writing statistics | Sentence lengths, vocabulary diversity, citation-like markers and invisible characters | Descriptive only. The app does not verify citations. |

## Long documents

The section explorer shows the share of eligible words in AI-like, human-like, inconclusive and withheld sections. These percentages describe section labels. They do not establish how much text a person or a generator wrote. The index covers only assessed sections. Below 70% coverage, the report gives a partial reading or withholds the index if nothing can be assessed. A tentative trend still counts as inconclusive. Reanalyze older saved reports to apply this version.

## Boundaries and privacy

- Maximum 10 submissions, 10 uploaded or pasted references, 10 MB and 500,000 characters per file, 150 PDF pages. Allow 50 eligible words for style checks and 200 for a model reading. Text-only PDFs and DOCX body text are supported. Image-only pages, tracked changes, complex formatting, charts and footnotes may require manual review or external OCR.
- A Web Worker handles analysis. The browser loads local application assets and parses documents without sending them to a scoring server. The app uses no analytics. The hosting provider may record ordinary page requests.
- Reports stay in memory unless saved or exported. Saved reports use unencrypted browser IndexedDB on the current origin. A saved review may contain document text, other submissions' names, reference excerpts and comments. Review before sharing. Use **Saved reports** to delete copies and close the tab to discard working memory. Protect downloads separately.
- The SHA-256 fingerprint covers the original extracted UTF-8 text before filtering. It cannot authenticate authorship, prevent report edits or verify the original binary.
- No proprietary submission index, internet crawl, paraphrase guarantee, multi-user permissions, institutional SSO, signed audit trail or LMS integration. Validate locally, establish privacy and appeals policies, and assess accessibility and security before institutional deployment.

## Development

The browser code is in **src/**. The build copies PDF.js and its license from the pinned npm package. The **training/** directory contains reproducible training and evaluation scripts. See [the model card](MODEL_CARD.md) for dataset revisions, validation, risks and interpretation.

Run **npm test** for deterministic regression tests covering model parity, withholding, extraction errors, exclusions, overlap, batch isolation, document fingerprints and text escaping.

## Report and deployment checks

The **Offline report** button downloads a standalone, script-free HTML file that opens without a Quillscan account or network connection. Like a printed review, it contains document text, source details and reviewer notes. The mint source marks show exact matched spans. Older saved records without span data retain whole-sentence highlighting.

Both Vercel and Render deploy directly from `main`. Each origin has its own browser storage. Moving between them will not transfer previously saved reviews. Vercel runs `npm test && npm run build`, publishes `dist`, and serves `api/*.mjs` serverless routes. For Render, use the included `render.yaml` Blueprint (Node 24 Web Service running `node server.mjs`, which serves both `dist` and `/api/*` routes) with build command `npm install --omit=optional --ignore-scripts && npm test && npm run build` and start command `node server.mjs`. If your Render service is configured as a Static Site publishing `dist`, the frontend still runs locally with online API toggles gracefully falling back.

### Browser acceptance suite

Run only on an isolated local test origin with an empty browser profile. The suite creates and deletes a synthetic saved review. It inspects downloadable content and print markup without sending print jobs. In addition to the normal build tools, install python-docx and reportlab for the test fixtures.

~~~sh
npm run build
node -e "import('./src/ui.mjs').then(x=>process.stdout.write(x.sample))" > dist/text
python tests/fixtures.py
cp tests/browser.html dist/
python -m http.server 8080 --bind 127.0.0.1 --directory dist
~~~

Open http://127.0.0.1:8080/browser.html and wait for **COMPLETE**. Run **npm run build** again to remove the temporary fixtures before deployment.

## Deep passage scan

Enabled by default. In the Model tab, open a sentence range under **Passage cross-checks** to inspect it. The local classifier rereads about 145 words on each side of every section break, keeping sentences intact. For single sections of at least 300 words it checks the opening and closing passages of about 220 words each. Only distinct subranges of 200–500 words qualify. The same quality and sensitivity checks apply.

The viewer prioritizes AI-like or human-like labels missing from the adjacent primary sections. Optional neural excerpts with an opposing decisive label appear separately. These checks can reveal sensitivity to passage boundaries. They reuse the text and do not contribute extra votes, alter the index or change the risk rating. No additional text leaves the browser for deep scanning. The AI writing print view includes these ranges. The model weights are unchanged and no increase in detection accuracy has been established.
