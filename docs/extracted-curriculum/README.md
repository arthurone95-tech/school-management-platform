# Extracted curriculum

This folder holds machine-readable curriculum extracts derived from the NaCCA PDFs.

`manifest.json` is the canonical extraction tracker. It records every source PDF, its subject and level, the planned or completed output file, the extraction status, the sub-strand and content-standard counts, and any known gaps in the source document.

## Status values

- `not_started`: the source PDF has not been extracted.
- `complete`: the output file exists and the recorded counts have been checked against it.

Counts are `null` until extraction is complete.

## Current progress

| Item | Value |
| --- | ---: |
| Source PDFs | 30 |
| Extraction records | 33 |
| Complete | 21 |
| Not started | 12 |
| Extracted strands | 276 |
| Extracted sub-strands | 983 |
| Extracted content standards | 1,364 |

The three combined B1-B6 primary PDFs (History, Physical Education, and Religious and Moral Education) produce two output files each: a B1-B3 file in `primary_lower/` and a B4-B6 file in `primary_upper/`. They are recorded as separate extraction records against the same source PDF.

## Counts by level

| Level | Strands | Sub-strands | Content standards |
| --- | ---: | ---: | ---: |
| KG1 | 7 | 28 | 27 |
| KG2 | 7 | 28 | 28 |
| B1 | 39 | 123 | 149 |
| B2 | 35 | 120 | 148 |
| B3 | 37 | 133 | 165 |
| B4 | 51 | 175 | 276 |
| B5 | 52 | 193 | 295 |
| B6 | 48 | 183 | 276 |
| **Total** | **276** | **983** | **1,364** |

## Output layout

- KG: `kg/`
- Primary lower (B1-B3): `primary_lower/`
- Primary upper (B4-B6): `primary_upper/`
- JHS CCP (B7-B9): `jhs_ccp_b7_b9/`

## Completed KG extract

| Subject | Levels | Strands | Sub-strands | Content standards |
| --- | --- | ---: | ---: | ---: |
| Kindergarten Curriculum | KG1-KG2 | 14 | 56 | 55 |

## Completed primary lower (B1-B3) subjects

| Subject | Levels | Strands | Sub-strands | Content standards |
| --- | --- | ---: | ---: | ---: |
| Mathematics | B1-B3 | 12 | 27 | 46 |
| English Language | B1-B3 | 15 | 93 | 102 |
| Science | B1-B3 | 15 | 39 | 65 |
| Ghanaian Language | B1-B3 | 15 | 87 | 92 |
| Our World and Our People | B1-B3 | 15 | 60 | 69 |
| Creative Arts | B1-B3 | 6 | 24 | 42 |
| History | B1-B3 | 8 | 14 | 14 |
| Physical Education | B1-B3 | 14 | 14 | 14 |
| Religious and Moral Education | B1-B3 | 11 | 18 | 18 |

All B1-B3 outputs were reconciled against the four-part content-standard codes printed in their source PDFs. No output file contains duplicate codes, malformed four-part codes, or empty descriptions.

## Completed primary upper (B4-B6) subjects

| Subject | Levels | Strands | Sub-strands | Content standards | B4 | B5 | B6 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mathematics | B4-B6 | 13 | 37 | 71 | 26 | 24 | 21 |
| English Language | B4-B6 | 19 | 147 | 192 | 64 | 64 | 64 |
| Science | B4-B6 | 15 | 41 | 62 | 19 | 23 | 20 |
| Ghanaian Language | B4-B6 | 18 | 104 | 105 | 35 | 35 | 35 |
| Our World and Our People | B4-B6 | 15 | 51 | 70 | 23 | 25 | 22 |
| Creative Arts | B4-B6 | 6 | 24 | 42 | 14 | 14 | 14 |
| French | B4-B6 | 12 | 52 | 205 | 65 | 71 | 69 |
| Computing | B4-B6 | 15 | 42 | 44 | 7 | 18 | 19 |
| History | B4-B6 | 12 | 18 | 20 | 9 | 7 | 4 |
| Physical Education | B4-B6 | 14 | 15 | 15 | 5 | 6 | 4 |
| Religious and Moral Education | B4-B6 | 12 | 20 | 21 | 9 | 8 | 4 |

All B4-B6 outputs were reconciled against their source PDFs. For French, the reconciliation uses four-part prefixes of the printed five-part indicator codes because that PDF does not print separate content-standard codes in its Content Standards column. No output file contains duplicate codes, malformed B4-B6 codes, or empty descriptions.

## Known source gaps

- `KG-Curriculum.pdf`, KG1, Strand 3 `VALUES AND BELIEFS`, sub-strand 2 `MY CULTURAL VALUES`: the Content Standard cell is blank in the source PDF. The extract intentionally stores an empty `content_standards` array rather than inventing text.
- `KG-Curriculum.pdf`, KG2, Strand 1 `ALL ABOUT ME`, sub-strand 3: content standard `K2.1.3` is printed without the fourth code segment in the source PDF. It is preserved as printed rather than normalized or invented.
- `MATHS-LOWER-PRIMARY-B1-B3.pdf`, B2, Strand 1 `NUMBER`, sub-strand 2: the sub-strand heading is not printed in the source PDF for content standards `B2.1.2.1`–`B2.1.2.4`. `sub_strand_name` is left empty and the number is derived from the content-standard code.
- `ENGLISH-LOWER-PRIMARY-B1-B3.pdf`, B1, Strand 1 `Oral Language`: content standard `B1.1.4.1` (`Respond to stories`) is printed under Sub-Strand 3 `Story Telling`, content standard `B1.1.5.1` (`Perform stories`) under Sub-Strand 4 `Dramatisation and Role-Play`, and no Sub-Strand 5 heading is printed. The source numbering skips content standard `B1.1.3.1`; the prints were extracted against their heading names and the codes were preserved as printed.
- `GHANAIAN-LANGUAGE-B1-B3.pdf`: the source text contains four-part codes `B2.1.1.3` and `B3.1.1.3` in the Indicators column; these are misnumbered indicators, not content standards, and are excluded from the output.
- `RELIGIOUS-AND-MORAL-EDUCATION-B1-B6.pdf`, B1-B3: strand and several sub-strand headings are missing or unreliable in the source. Empty names are left empty and printed content-standard codes are preserved.
- `MATHS-UPPER-PRIMARY-B4-B6.pdf`: several sub-strand headings are not printed, and B6 Strand 5 has no reliable strand heading. Names are left empty where the source does not provide them and numbers are derived from printed codes.
- `ENGLISH-B4-B6.pdf`: B4 Strand 7 and B5 Strand 4 Sub-Strand 6 have no reliable printed heading. Names are left empty and codes are preserved as printed.
- `GHANAIAN-LANGUAGE-B4-B6.pdf`: B5 Strand 1 Sub-Strand 11 is printed under a repeated Sub-Strand 10 heading. The name is left empty and the code-derived sub-strand number is retained.
- `OUR-WORLD-AND-OUR-PEOPLE-B4-B6.pdf`: B5 Strand 1 Sub-Strand 1 is mislabelled as `Strand 1: Nature of God`, and B6 Strand 4 Sub-Strand 6 has no printed heading. Names are left empty and codes are preserved as printed.
- `FRENCH-B4-B6.pdf`: B6 Strand 1 Sub-Strand 5 has no printed heading, and B6 Strand 2 Sub-Strand 2 is printed as an unnumbered `SUB-STRAND: Parler de son école`. Names are left empty where no number is printed and codes are derived from the printed four-part prefixes.
- `COMPUTING-B4-B6.pdf`: B5 Strand 1 Sub-Strand 2 has a blank heading, B5 Strand 6 Sub-Strand 1 is combined with its strand heading, and B6 Strand 5 Sub-Strand 3 has no printed heading. Names are left empty where unreliable and codes are preserved as printed.
- `HISTORY-B1-B6.pdf`, `PHYSICAL-EDUCATION-B1-B6.pdf`, and `RELIGIOUS-AND-MORAL-EDUCATION-B1-B6.pdf`: a few B4-B6 sub-strand headings are missing or misplaced. Names are left empty where the source does not provide a reliable heading and content-standard codes are preserved.

## Source notes

- Creative Arts content-standard codes in the source use spaced forms (for example `B1 1.1.1`). They were normalized to the four-part `B{level}.{strand}.{sub-strand}.{number}` form; no five-part indicator codes were included.
- Codes repeat across subjects because each subject restarts its own strand numbering (for example `B1.1.1.1` appears in Mathematics, English, Science, Ghanaian Language, OWOP, and Creative Arts with different strand/sub-strand meanings).
- The combined B1-B6 sources now have both B1-B3 and B4-B6 extracted. Their B4-B6 outputs are recorded separately against the same source PDF.
- In `FRENCH-B4-B6.pdf`, the Content Standards column contains sub-strand headings, while content-standard codes are printed as four-part prefixes of five-part indicator codes in the Indicator column. Extraction records the four-part prefix and the explicit statement before `Ex.`; five-part indicator codes are not included as content standards.
- RME sub-strand names are missing for some sub-strands because the source PDFs do not print reliable strand/sub-strand headings; `sub_strand_name` is left empty and content-standard codes are preserved as printed.

## Updating

When a PDF is extracted:

1. Write the JSON to the output path recorded in `manifest.json`.
2. Set `status` to `complete`.
3. Record `sub_strand_count` and `content_standard_count`.
4. Add any source gaps to `known_source_gaps`.
5. Update `updated_at` and the `totals` block.
