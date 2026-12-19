# QS-EN-2.0 · English style classifier

## Intended use

A prompt for human review of English prose. The output is model similarity on a 0–100 scale, with no estimate of the number of generated words. No claim of superiority to other detectors has been tested. Authors can use shared conventions and models can imitate individual styles. Scores can change after editing, formatting or extraction.

## Data and fitting

- [Shijaku's paired essays](https://github.com/rexshijaku/chatgpt-generated-text-detection-corpus/tree/c0eb34cfd5c96cc02f7109a561eb753128cae9e6) supplied 126 prompt pairs of TOEFL-style essays and ChatGPT responses.
- [2026 AI Detector Benchmark](https://github.com/mattc95/2026-AI-DETECTOR-BENCHMARK/tree/f802ae0f346ebba38aea30cbc80f48dd4de30339) supplied 702 texts with at least 200 whitespace-separated words. The pipeline reserved 173 texts from six entire source groups. The other 529 entered training. Because part of this published benchmark is used for training, comparisons to the original leaderboard would be invalid.
- Training used 781 examples, 387 labeled human and 394 labeled machine. The input digest, feature names, means, scales, coefficients and intercept are embedded in [model.mjs](src/model.mjs). No raw training documents are distributed. See the two upstream notices in [training](training/). Review underlying source rights and intended use separately.
- A standard scaler and L2 logistic regression with C = 0.10 use word frequencies, vocabulary diversity, punctuation, sentence length variation, repeated pairs and other style measurements. Word contributions are correlated and reflect model behavior only. Features can learn source formatting and genre. Exact text duplicates are removed, but prompt similarity, near duplicates or prior model exposure could remain.
- Five-fold grouped cross-validation on whole training documents keeps each essay prompt together and each benchmark source together. Whole-document ROC AUC was 0.9301. At a diagnostic cutoff of 0.5, the model misclassified 53 human and 45 machine examples. This is a training diagnostic, separate from the browser settings.

## Browser scoring

Cleaning normalizes Unicode, removes selected invisible characters and applies selected exclusions. The bibliography filter starts at a standalone References, Bibliography or Works Cited heading. A double-quote filter handles paired passages up to 3,000 characters. Source matching normalizes case and ignores most punctuation, retaining internal apostrophes and hyphens. It can span sentence boundaries.

Sections end after at least 310 words at a sentence boundary when at least 200 words remain. The model withholds sections below 200 words, below 8% common English words, or with extreme feature values (three absolute standardized values over 4 or one over 12). These are heuristics. Any withheld section suppresses the overall score. Remaining results use a word-weighted average. Readings up to 20 are human-like and readings of 80 or above are AI-like. Opposite extremes across sections yield mixed signals. All other readings are inconclusive. Thresholds are exploratory.

## Observed errors

The following evaluation used the browser scoring code on default normalized text without optional quote or bibliography removal. Mixed readings are grouped with inconclusive results. The first set holds out Wikipedia, Enron emails, PubMed abstracts, GPT-5 mini, Grok 4 and Claude 3.7 Sonnet. The second check uses [external controls](https://github.com/myster-t/ai-text-detector/tree/0c0d9483c85561fb2c652830dc7aeec8e54ecfb4/controls), excluding the 13 benchmark-derived texts to avoid reuse.

| Evaluation | Label | Human-like | AI-like | Inconclusive | Withheld | Total |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Reserved sources | Human | 57 | 3 | 21 | 9 | 90 |
| Reserved sources | Machine | 0 | 71 | 5 | 7 | 83 |
| Additional controls | Human | 21 | 2 | 5 | 7 | 35 |
| Additional controls | Machine | 3 | 5 | 5 | 6 | 19 |

**The model missed many examples outside its training domains.** The 54 controls were also used to diagnose a prior prototype, so this is a development check. Neither collection represents a particular university or employer. Human and generated samples differ in subject, provenance, length and style. Rates may shift substantially on actual submissions. There is no validated fairness claim for multilingual writers, students with disabilities, specific subjects or new generators. Mixed and paraphrased documents are particularly uncertain.

## Reproduction

From the repository root, with Node 24 and Python 3.12, clone the sources outside the application tree and pin their revisions. Training rewrites the embedded model. Use a clean working copy. Browser ICU versions and numerical libraries may produce slight differences.

~~~sh
git clone https://github.com/rexshijaku/chatgpt-generated-text-detection-corpus ../qs-essays
git -C ../qs-essays checkout c0eb34cfd5c96cc02f7109a561eb753128cae9e6
git clone https://github.com/mattc95/2026-AI-DETECTOR-BENCHMARK ../qs-bench
git -C ../qs-bench checkout f802ae0f346ebba38aea30cbc80f48dd4de30339
git clone https://github.com/myster-t/ai-text-detector ../qs-controls
git -C ../qs-controls checkout 0c0d9483c85561fb2c652830dc7aeec8e54ecfb4
python -m pip install -r training/requirements.txt
python training/train.py ../qs-essays/full_texts ../qs-bench/data
node training/check.mjs ../qs-controls/controls
npm test
~~~

## Sensitivity review update

The original observations above predate this decision rule. The coefficients stay fixed. Each feature is reset individually to its training mean. If any resulting index crosses the decision threshold, the label becomes inconclusive. Multi-section bounds are word-weighted sums of section extremes. This is a stress test, not a statistical confidence interval. Repeated sentences of six or more words accounting for at least 35% of section words after their first appearance cause withholding. Paragraphs below 200 words receive no classification.

Rerunning the same reserved sources with the updated rule produced these results.

| Label | Human-like | AI-like | Inconclusive or mixed | Withheld |
| --- | ---: | ---: | ---: | ---: |
| Human | 33 | 0 | 48 | 9 |
| Machine | 0 | 66 | 10 | 7 |

This reduced false alarms on the reserved human texts from three to zero, while reducing directional decisions from 131 to 99 of 173. These previously studied sources are a regression check. No general accuracy guarantee follows from these counts. The separate external controls above have not been rerun for this revision.

## Long-document update

This replaces the previous all-sections requirement. The overall index is a word-weighted mean over assessed sections. A document with less than 70% of eligible words assessed receives only a partial reading. With zero assessed words the index is withheld. Sensitivity probes now reset the same feature across sections and average the resulting scores before finding the extremes. Opposing stable section labels indicate mixed signals.

When the aggregate fails the sensitivity test at 20 or 80, a tentative trend may be shown if two or more stable sections support the direction, none oppose it and the range stays on the same side of 50. The strict label stays inconclusive. These criteria are exploratory. The original weights and training data are unchanged.

| Reserved sources | Human-like | AI-like | Inconclusive, mixed or partial | Withheld |
| --- | ---: | ---: | ---: | ---: |
| Human | 33 | 0 | 52 | 5 |
| Machine | 0 | 68 | 14 | 1 |

This is a rerun on previously studied sources. Neither the counts nor stress tests on concatenated examples establish accuracy on real long submissions.
