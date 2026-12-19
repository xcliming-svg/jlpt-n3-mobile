# Vocabulary sources
Shikken N3 CSV: https://shikken.app/en/jlpt-n3-vocabulary-list/shikken-jlpt-n3-en.csv
Downloaded 2026-12-19; 1652 rows, sequential ranks, nonempty word, reading, English meaning. Shikken and JMdict (EDRDG), CC BY-SA 4.0; original attribution retained in raw CSV. Processed JSON preserves source ranks.

N4 and N5 downloaded 2026-12-19 from corresponding Shikken CSV URLs. Counts: N4 632, N5 677. JSON files preserve original rank. Hanja inventory contains 1297 unique symbols from all three levels, including iteration mark 々.

## Korean hanja readings
Primary source: libhangul hanja.txt, copyright Choe Hwanjin 2005,2006; original license header retained in the raw data. Original direct match counts: 1108 matched (1013 single entries, 95 multi entries), 189 unmatched including 々.
- hanja-mapped.json: original direct dictionary candidates.
- hanja-variants.json: variant correspondence and supplementary candidates.
- hanja-selection.json: all 1297 symbols, candidate provenance and editorially selected display readings; seven missing dictionary glosses supplemented using external references recorded per character.
- hanja-display.json: compact display mapping; 1281 symbols have one reading, 15 have two, and only the iteration mark has none.
- ../hanja-data.js: offline browser-compatible runtime generated from the selection.
Representative Korean glosses are editorial selections; uncommon secondary readings are omitted. Corpus-based Korean reading frequency has not been quantitatively measured. Some glosses are normalized for learning, and Japanese-created characters are labeled with learning-oriented readings when appropriate. Supplementary sources are recorded per entry. Structural checks passed: complete inventory coverage, no duplicated display entries, max two readings, no blank entry except 々.

## Korean N3 vocabulary
- n3-vocabulary-ko.json contains all 1652 N3 entries with Korean editorial translations. Original rank, word, reading and English meaning are preserved exactly.
- 15 entries are flagged source_review_required for possible sense/orthography differences; they retain translation drafts and review notes. The Korean translations are not independently dictionary-certified.
- vocabulary-level-overlap.json compares all 2961 N3/N4/N5 entries using NFKC-normalized exact word + reading. Zero cross-level exact matches; 22 groups share spelling but differ in reading across levels. No entries removed.

## Korean N4/N5 auxiliary vocabulary
- n4-vocabulary-ko.json: 632 entries; n5-vocabulary-ko.json: 677 entries. All have editorial Korean meanings; original rank, word, reading, and English meaning preserved.
- Six N4 and nine N5 entries carry source_review_required notes (sense or orthography differences). Translations have not been independently dictionary-certified.
- Total N3/N4/N5 Korean meanings: 2961 of 2961 entries.
## CEJC conversation frequency (provisional mapping)
- Official source: https://www2.ninjal.ac.jp/conversation/cejc/cejc-wc.html (short-unit vocabulary table, version 202209). Direct official download failed; the public GitHub mirror was read instead. Official archive identity has not been independently verified.
- Mirror: https://github.com/forsakeninfinity/CEJC_yomichan_freq_dict/blob/main/2_cejc_frequencylist_suw_token.tsv; blob SHA: 1301f760a4d0181ac81867ef5fe704b74f552f5b.
- cejc-202209-overall.tsv: extracted eight overall-frequency fields, 29,534 rows; cejc-source.json records provenance.
- n3-vocabulary-frequency.json: 1,652 entries (1,473 lemma/POS matches, 21 unresolved candidate matches, 158 unavailable including one sense mismatch).
- n4-vocabulary-frequency.json: 632 entries (562 matches, 6 unresolved, 64 unavailable).
- n5-vocabulary-frequency.json: 677 entries (572 matches, 11 unresolved, 94 unavailable).
- n3-frequency-order.json: 1,473 entries provisionally ordered by CEJC rank; 179 held without a frequency_order. Original vocabulary ranks are preserved. This is not the final semantic learning sequence.
- cejc-unresolved-review.json: all 354 held entries, with editorial review categories (38 multiple POS/lemma candidates, 22 alternate-form reference only, 134 possible multiunit expressions, 4 possible inflections, 155 no verified matches, 1 sense mismatch). Categories are review hypotheses, not measured tokenization results. Related form references are not assigned as the target frequency.
- Second pass: 26 POS candidates selected editorially based on gloss and one long-vowel spelling variant matched. All five modified/new files read back exactly; original data fields and all assigned/reference frequencies checked against source; ordering checked.
- Frequency is lemma/POS-level, not sense-specific. Unavailable does not mean zero frequency. Ambiguous candidates are retained for review but excluded from frequency_order. Matching aliases and POS choices are editorial.
- Verification: all six saved files read back identically; every assigned rank/frequency/PMW/POS combination exists in extracted TSV, and provisional order and source ranks validated.

Still pending: independent verification of flagged entries and unresolved matches, semantic/collocation learning sequence, complete lesson generation.


## N3 semantic learning sequence — draft
- n3-learning-order-draft.json: all 1,652 N3 source entries, exactly once; each original rank, spelling, reading and Korean gloss preserved. 16 broad semantic domains, 148 editorial groups; author-selected local sequence based on meaning/usage scenario and likely collocational relationships (not a measured collocation corpus).
- n3-learning-groups.json: group membership, order, boundaries, and median observed CEJC rank (lower median; only lemma/POS matched ranks counted). Domain order and group order within each domain are ranked by median CEJC rank, with original editorial ordering as the stable tie-break. Within groups semantic sequence takes priority over frequency. Unavailable frequencies remain null and all entries remain included.
- n3-sentence-target-plan.json: 1,654 pending sentence slots; each target at learning index i is required in slots i, i+1, i+2, with new/review roles. 4,956 target placements. 294 slots span a group boundary, including 30 crossing a domain boundary; these require deliberate transition sentence authoring or local sequence revision. Source sense/reading review flags preserved. No actual Japanese sentences have been authored from this plan yet.
- Validation: all three files read back identically; all original 1,652 records present exactly once, all slots present, every target assigned in exactly three consecutive slots, all new/review placement and group boundaries checked. This validates structure only; naturalness and actual collocations remain to be verified during writing. Draft is not yet integrated into the application.

## Actual N3 lessons — authoring batch 1
- Local sequence revisions to the first 81 entries were made for greeting, requests, discussion and conversational transitions. Updated full draft still has 1,652 unique vocabulary entries across 16 domains and 149 contiguous groups. Semantic order takes precedence over median-frequency order for revised groups. Remainder remains a provisional authoring plan.
- n3-lessons-authored.json: 81 original editorial-draft sentences with Korean translations, token surfaces/readings/context glosses, target IDs and grammar chips. 79 learning targets have all three required appearances; two are in progress. 1,573 sentence slots still require authoring. There are 296 cross-group slots in the revised plan. No unfilled slots are rendered as lessons.
- data.js now includes all 1,652 N3 vocabulary entries and 81 authored sentences; previous sample backed up as data-sample.js. Tested seven saved files read back identically; all source ranks/spellings/readings/glosses preserved, all 1,654 plan slots validated, 240 actual target occurrences match each slot, no duplicate Japanese sentences. Mock DOM tested 1,146 token popups and 62 grammar popups, navigation, new/review classes, toggles, saved-state restoration. Actual browser UI, independent Japanese proofreading, and full grammar/auxiliary dictionary coverage remain pending.

## Current checkpoint — 770 lessons
770 authored lessons are integrated into data.js; 768 targets have completed three consecutive designated appearances, 884 slots remain. Earlier batch records above are historical. Structural validation: sequential indexes, token reconstruction, target IDs, runtime token/translation equality, and unique Japanese sentences passed. Independent linguistic review and actual browser testing remain pending.
