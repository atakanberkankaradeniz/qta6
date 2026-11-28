# Outline: a future pre-test / post-test study of learning (not run)

This is a plan for a **separate** study. The usability playtest ([`human_playtest_protocol.md`](human_playtest_protocol.md)) cannot measure learning: it is small, uses questions tied to the screens the participants just saw, and has no comparison condition. Nothing below has been carried out; there are no participants, results, effect sizes or quotes.

## Question
Do players answer **new** questions about quantum error detection, mitigation and correction better after playing the Quick Demo (and, in a second arm, a comparison activity) than before?

## Instruments
* **Novel transfer items.** Questions written for the study, not copied from campaign screens, hints or the Codex, and set in situations the game does not show (other circuits, other numbers, other codes). Example *types* (no item text is fixed yet): interpret a kept-shot fidelity and an acceptance for a different circuit; decide whether a quiet syndrome implies a preserved logical state for a repetition code with a different error; choose between two mitigation strategies under a stated shot budget and justify it.
* **Two equivalent forms (A and B)** with the same number of items per concept and difficulty, built from one blueprint. Equivalence is checked before the study (piloting on people who do not take part in the main study) and the form order is counterbalanced: half the participants take A before and B after, half the reverse.
* **Scoring rubric** per item (0/1/2 with anchored descriptions, as in the playtest rubrics), written before any data are collected.

## Design
* **Pre-test → activity → post-test**, with the same time limit for both tests. Activity: the Quick Demo (fixed duration), and in a comparison arm a non-game activity of the same duration covering the same concepts (for example a short reading with the same figures). Random assignment to the arms.
* **Blind scoring.** Answers are exported without condition, time point or form labels; two raters score them independently with the rubric; disagreements are resolved by discussion and the inter-rater agreement (for example Cohen's kappa) is reported.
* **Sample size from a stated objective, not a guess.** Before recruiting, fix the smallest difference in mean post-test score (or gain) that would matter educationally and the precision required, estimate the score variance from the pilot, and compute the sample size from these for the planned analysis (a stated power for a two-group comparison of gains, or a target width of the confidence interval of the difference). The numbers are not chosen here: they depend on the pilot.
* Pre-registration of the hypotheses, the analysis and the exclusion rules before the main data collection.

## What the design can and cannot establish
* **One group, pre and post only:** an *observed* change in scores. It cannot separate the game's effect from test-retest practice, the pre-test itself, or anything else that happened between the tests; it supports no causal claim about the game.
* **Randomised two-arm design with equivalent forms:** a difference in gains between the arms can be attributed to the activity (game versus comparison) for this population, these items and this duration — and to nothing broader. It does not show long-term retention (that needs a delayed post-test), transfer to other topics, or that every part of the game contributes.
* Results are reported with confidence intervals and the stated sample size; non-significant or negative results are reported as well.

## Ethics and data
Informed consent, the option to stop at any time, pseudonymous IDs, no names in the repository, and storage of raw answers outside the public repository.
