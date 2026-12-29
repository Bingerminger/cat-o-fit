# Methods & sources

**English** · [Deutsch](../de/knowledge/methods-and-sources.md)

Which method is behind which number – and where it comes from. Cat-O-Fit calculates with published,
verifiable methods; where the research supports less than the reputation of a figure suggests, the app
says so.

> Part of the [documentation](../README.md) · [Understand](../README.md#understand) ·
> The formulas are under [Training science](training-science.md).

**On this page:**

- [Training and load](#training-and-load)
- [Energy and nutrition](#energy-and-nutrition)
- [Lab values](#lab-values)
- [Supplements](#supplements)
- [Exercises and prevention](#exercises-and-prevention)

---

## Training and load

| Figure in Cat-O-Fit | Method | Source |
|---|---|---|
| Current form, prediction, training pace | VDOT (equivalence of performance via oxygen uptake) | Daniels J: *Daniels' Running Formula*, 3rd ed., Human Kinetics 2013 (tables after Daniels & Gilbert, *Oxygen Power*, 1979) |
| Prediction without any recent run (none of 3 km or more in six weeks; with only easy runs the form is estimated from them, flagged as likely too low) | Riegel formula T₂ = T₁ · (D₂/D₁)^1.06 | Riegel PS: Athletic records and human endurance. *American Scientist* 69 (1981), 285–290 |
| Fitness, fatigue, form | Fitness-fatigue model (exponential smoothing, 42 and 7 days) | Banister EW et al.: A systems model of training for athletic performance. *Aust J Sports Med* 7 (1975), 57–61 |
| Load points | Session RPE: minutes × effort | Foster C et al.: A new approach to monitoring exercise training. *J Strength Cond Res* 15 (2001), 109–115 |
| Strength history from other apps | The apps’ RPE per set does not become the session effort (it rates one set; the session RPE of strength training lies below the average of the sets) | Sweet TW, Foster C, McGuigan MR, Brice G: Quantitation of resistance training using the session rating of perceived exertion method. *J Strength Cond Res* 18 (2004), 796–802 |
| Monotony and strain | Weekly average ÷ standard deviation of the daily load | Foster C: Monitoring training in athletes with reference to overtraining syndrome. *Med Sci Sports Exerc* 30 (1998), 1164–1168 |
| Load ratio (ACWR) | 7 days against the 21 days before, **uncoupled** | Hulin BT et al., *Br J Sports Med* 50 (2016), 231–236; Gabbett TJ, *Br J Sports Med* 50 (2016), 273–280 |
| … and its limits | No injury prediction, no promise of protection; uncoupled calculation | Lolli L et al.: Mathematical coupling causes spurious correlation within the conventional acute-to-chronic workload ratio calculations. *Br J Sports Med* 53 (2019), 921–922; Impellizzeri FM et al.: Acute:chronic workload ratio: conceptual issues and fundamental pitfalls. *Int J Sports Physiol Perform* 15 (2020), 907–913 |
| Automatic volume adjustment | at most −15 % of the easy running volume of the week, quality sessions unchanged; the thresholds (load ratio 1.3/1.5 and form “clearly tired”, each only when the person's ratio is more than 15 % above the plan's own ratio for the same days, from the plan's fifth week; average RPE 7.5; more than 30 % of last week's running km missed) are the app's own rule of thumb | principle “less volume, same intensity” as in the tapering research: Bosquet L et al.: Effects of tapering on performance: a meta-analysis. *Med Sci Sports Exerc* 39 (2007), 1358–1365 |
| Threshold pace from a performance test | counts in the form estimate like one hard run on the test day, for its six weeks; converted with the app's own threshold range (86–90 % of VDOT, the tested pace in the middle), so the card shows it again | Daniels (above) |
| Power zones from FTP | levels 1–5 relative to threshold power: below 55 %, 56–75 %, 76–90 %, 91–105 %, 106–120 % | Coggan A: Power training levels (TrainingPeaks, 2016); Allen H, Coggan A, McGregor S: *Training and Racing with a Power Meter*, 3rd ed., VeloPress 2019 |
| CSS (critical swim speed) | slope of distance over time of maximal swims; from a 400 m and a 200 m test: (time 400 − time 200) ÷ 2 per 100 m | Wakayoshi K et al.: A simple method for determining critical speed as swimming fatigue threshold in competitive swimming. *Int J Sports Med* 13 (1992), 367–371 |
| Max HR estimate | 208 − 0.7 × age | Tanaka H, Monahan KD, Seals DR: Age-predicted maximal heart rate revisited. *J Am Coll Cardiol* 37 (2001), 153–156 |
| HR zones with resting heart rate | Heart rate reserve | Karvonen MJ, Kentala E, Mustala O: The effects of training on heart rate. *Ann Med Exp Biol Fenn* 35 (1957), 307–315 |
| HR zones from threshold HR | Zones as a percentage of lactate-threshold HR; field test: average HR of the last 20 of 30 minutes | Friel J: *The Triathlete's Training Bible*, 4th ed., VeloPress 2016 |
| Effort from heart rate (without your own rating) | Average HR as a percentage of max HR → level on the 0–10 scale; only an input value for the load points, your own rating takes precedence | Intensity levels after Garber CE et al.: ACSM Position Stand: Quantity and quality of exercise for developing and maintaining cardiorespiratory, musculoskeletal, and neuromotor fitness in apparently healthy adults. *Med Sci Sports Exerc* 43 (2011), 1334–1359 |
| HRV in readiness | 7-day mean of the logarithmised value against your own 28-day range (mean ± 0.5 standard deviations) | Plews DJ et al.: Training adaptation and heart rate variability in elite endurance athletes: opening the door to effective monitoring. *Sports Med* 43 (2013), 773–781; Buchheit M: Monitoring training status with HR measures: do all roads lead to Rome? *Front Physiol* 5 (2014), 73; the band of ± 0.5 standard deviations after Vesterinen V et al.: Individual endurance training prescription with heart rate variability. *Med Sci Sports Exerc* 48 (2016), 1347–1354; a missing day does not drop the mean (at least 3 values a week: Plews DJ et al., *Int J Sports Physiol Perform* 9 (2014), 783–790) |
| Elevation gain in the form estimate | Rule of thumb: with more than 5 m of climbing per km, every metre climbed counts like 6 m on the flat | based on the energy cost of uphill running: Minetti AE et al.: Energy cost of walking and running at extreme uphill and downhill slopes. *J Appl Physiol* 93 (2002), 1039–1046 |
| Heat hint (“about …% slower than planned”) and heat in the form estimate | Rule of thumb: from 20 °C, about 0.4% per degree above 15 °C, at most 8% – the hint uses the daily high and names the percentage from 24 °C (below that the 2–3% stay within everyday variation), the form estimate (since 4.2) the air temperature during the run, and a hot run counts with its cool-weather time; indoor runs get no weather correction | based on Ely MR et al.: Impact of weather on marathon-running performance. *Med Sci Sports Exerc* 39 (2007), 487–493 |
| Strength: next step | first raise the repetitions up to 12; after two sessions in a row with every set at 12, about 5 % more weight (the source: 2–10 %) on the smallest step there is (1 kg below 25 kg, otherwise 2.5 kg; 2.5/5 lb) – if that step is more than 10 %, first up to 15 repetitions or a set more (double progression) | Ratamess NA et al.: ACSM Position Stand: Progression models in resistance training for healthy adults. *Med Sci Sports Exerc* 41 (2009), 687–708 |
| Strength: estimated 1RM | weight × 36 ÷ (37 − repetitions), only for sets of up to 10 repetitions; a guide, not a tested maximum (estimates differ by exercise, the deadlift is underestimated) | Brzycki M: Strength testing – predicting a one-rep max from reps-to-fatigue. *J Phys Educ Recreat Dance* 64 (1993), 88–90; LeSuer DA et al.: The accuracy of prediction equations for estimating 1-RM performance in the bench press, squat, and deadlift. *J Strength Cond Res* 11 (1997), 211–213 |
| Strength on the days of club training, a short tempo run beside it | demanding work bundled on fewer days so that the days in between stay easy – a training principle, not a proven advantage; at least six hours between the two sessions advised; the tempo run holds 12 to 18 minutes at threshold | Robineau J et al.: Specific training effects of concurrent aerobic and strength exercises depend on recovery duration. *J Strength Cond Res* 30 (2016), 672–683 (58 amateur rugby players, seven weeks: strength grew less without a break than with six hours, VO₂peak most with 24 hours) |
| Weekly goals, programmes | 150–300 minutes of endurance per week, strength on two days – the fitness and weight-loss programmes reach it from 3 days a week; the strength programme puts strength first (60–100 min endurance), the mobility programme grows to 150 min in 12 weeks | WHO: *Guidelines on physical activity and sedentary behaviour*, Geneva 2020 |

---

## Energy and nutrition

| Figure in Cat-O-Fit | Method | Source |
|---|---|---|
| Basal metabolic rate (from age 19; with only the year of birth, from the year someone turns 19) | Mifflin-St Jeor | Mifflin MD, St Jeor ST et al.: A new predictive equation for resting energy expenditure in healthy individuals. *Am J Clin Nutr* 51 (1990), 241–247 |
| Energy availability, threshold 30 | (energy − exercise expenditure) ÷ fat-free mass | Loucks AB, Thuma JR: Luteinizing hormone pulsatility is disrupted at a threshold of energy availability in regularly menstruating women. *J Clin Endocrinol Metab* 88 (2003), 297–311 |
| RED-S, lower limit for men (25) | Classification, not a diagnosis | Mountjoy M et al.: 2023 International Olympic Committee's (IOC) consensus statement on Relative Energy Deficiency in Sport (REDs). *Br J Sports Med* 57 (2023), 1073–1097 |
| Protein 1.2–2.0 g per kg | Guideline for people who exercise | Thomas DT, Erdman KA, Burke LM: Nutrition and Athletic Performance (position statement of the ACSM, the Academy of Nutrition and Dietetics and Dietitians of Canada). *J Acad Nutr Diet* 116 (2016), 501–528 |
| Exercise expenditure (net in the balance, gross in the display) | Runs by distance (about 1 kcal per kg and km), other sports by MET values × body weight × duration (with only a distance: the duration the load assumes for the sport, e.g. 2.5 min/km cycling, 25 min/km swimming), based on the Compendium; net of the everyday expenditure of the same time | Ainsworth BE et al.: 2011 Compendium of Physical Activities. *Med Sci Sports Exerc* 43 (2011), 1575–1581 |
| Exercise expenditure from the watch | where Apple Health supplies active calories, they count instead of the estimate (net as above); energy availability says whether measured, partly measured or estimated | Watches estimate too – with noticeable deviation: Shcherbina A et al.: Accuracy in wrist-worn, sensor-based measurements of heart rate and energy expenditure in a diverse cohort. *J Pers Med* 7 (2017), 3 |
| Nutrition values of the ingredients | curated, rounded average values per 100 g or ml; then the food table with 7,140 foods (in German and English); optionally Open Food Facts (also by barcode) | Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0, [doi:10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0) (CC BY 4.0, shortened); Open Food Facts (ODbL), see [CREDITS](../../CREDITS.md) |

---

## Lab values

Every value also names its source in the app – in the detail view under “Basis of the ranges”.
Principle: **your lab's reference range takes precedence**; the sport target corridors are a second,
sport-related layer.

| Topic | Source |
|---|---|
| Sport corridor for ferritin and transferrin saturation | Peeling P, Sim M, McKay AKA: Iron status in sport (German edition: *Eisenstatus im Sport*), Gatorade Sports Science Institute (GSSI), *Sports Science Exchange* |
| Ferritin with inflammation (CRP from the same blood draw – up to 3 days apart for values entered with the report's date; the text then names the day) | WHO: *Guideline on use of ferritin concentrations to assess iron status in individuals and populations*, Geneva 2020 |
| Anaemia cut-offs for haemoglobin (12.0 / 13.0 / 11.0 g/dl) | WHO: *Guideline on haemoglobin cutoffs to define anaemia in individuals and populations*, Geneva 2024 |
| Following up a high transferrin saturation | EASL Clinical Practice Guidelines on haemochromatosis. *J Hepatol* 77 (2022), 479–502 |
| Vitamin D sufficient from 50 nmol/l; no consensus on higher targets | DGE reference value for vitamin D (2012; German Nutrition Society); Maughan RJ et al., IOC consensus 2018 (see below); Demay MB et al.: Vitamin D for the Prevention of Disease (Endocrine Society). *J Clin Endocrinol Metab* 109 (2024), 1907–1947 |
| Classification of holo-TC | LADR laboratory network (below 35 deficiency likely, 35–50 grey area) |
| CRP, CK and urea after endurance exercise | Thomas L (ed.): *Labor und Diagnose* (German laboratory-medicine reference), ch. 51; IQWiG, gesundheitsinformation.de (CRP) |
| fT3, testosterone, oestradiol as a sign of low energy | IOC consensus 2023 (REDs), see above |
| Limits for total, LDL and HDL cholesterol and triglycerides (5.0 / 3.0 / 1.0 men, 1.2 women / 1.7 fasting, 2.0 otherwise, in mmol/l); above 5.0 (LDL) and 10 (triglycerides) advice to see a doctor | Joint consensus of the European Atherosclerosis Society and the European Federation of Clinical Chemistry (EAS/EFLM) on what lab reports should flag: Nordestgaard BG et al. *Eur Heart J* 37 (2016), 1944–1958, [doi:10.1093/eurheartj/ehw152](https://doi.org/10.1093/eurheartj/ehw152); Langlois MR et al. *Clin Chem Lab Med* 58 (2020), [doi:10.1515/cclm-2019-1253](https://doi.org/10.1515/cclm-2019-1253) (HDL by sex). Recommended limits, no reference ranges; the consensus flags from these values on, the app only beyond them. In the 2016 paper 72% of adults were above that for total cholesterol and 60% above that for LDL |
| HbA1c below 39 mmol/mol (5.7%), fasting blood sugar below 5.55 mmol/l (100 mg/dl); from 48 (6.5%), 7.0 (126), or 11.1 (200) at any time of day advice to see a doctor; fasting = 8 hours or more; HbA1c no use after blood loss or donation | German Diabetes Association (DDG): Landgraf R et al. *Diabetol Stoffwechs* 20 (2025), S127–S143, [doi:10.1055/a-2566-7533](https://doi.org/10.1055/a-2566-7533) |
| Blood sugar: no lower limit, below 3.0 mmol/l (55 mg/dl) advice to see a doctor | No single value defines “too low”; symptoms start at about 3.0: Cryer PE et al. (Endocrine Society). *J Clin Endocrinol Metab* 94 (2009), 709–728 |
| Conversion of HbA1c | IFCC/NGSP master equation: % = 0.09148 × mmol/mol + 2.152 ([ngsp.org](https://ngsp.org/ifccngsp.asp)) |
| Blood lipids in pregnancy; after hard exercise | Lewek J et al. *Eur Heart J Open* 4 (2024), [doi:10.1093/ehjopen/oeae032](https://doi.org/10.1093/ehjopen/oeae032); Franczyk B et al. *Int J Mol Sci* 24 (2023), 4653 (one session: HDL up, triglycerides down, for up to 72 hours) |
| A trend only counts above natural variation (RCV) | EFLM Biological Variation Database (biologicalvariation.eu); biological variation of ferritin according to *Scand J Clin Lab Invest* 2023; for CRP, TSH and CK the change value after Fraser (RCV = √2 · 1.96 · √(CVA² + CVI²), CVI from EFLM, CVA assumed 5 %): 97 %, 52 %, 42 %; likewise HbA1c 15 % (CVI 1.6 % of the EFLM database, quoted from Gough A et al. *PLoS One* 18 (2023), e0289085), blood sugar 20 %, total cholesterol 21 %, LDL 26 %, HDL 21 %, triglycerides 58 % (CVI: Díaz-Garzón J et al. *Clin Chim Acta* 495 (2019); Ricós C et al. *Adv Lab Med* 1 (2020)); other values 25 % – Fraser CG: *Clin Chem Lab Med* 50 (2012), 807–812 |
| A lab value on its shown limit | lies within the range: limits are shown to three significant digits, so a value on them, typed in another unit, is compared with 0.5 % tolerance | – |
| Magnesium, whole blood and serum | usual ranges of large German laboratories (named per value in the app) |

---

## Supplements

| Topic | Source |
|---|---|
| Usual amounts and upper limits | BfR (German Federal Institute for Risk Assessment) proposals for maximum levels of vitamins and minerals in food supplements; EFSA, Tolerable Upper Intake Levels |
| Assessing products in high-performance sport | Maughan RJ et al.: IOC consensus statement: dietary supplements and the high-performance athlete. *Br J Sports Med* 52 (2018), 439–455 |
| Doping risk | Cologne List (products with batch-tested lots) |
| Iron never without a lab value | BfR; IOC consensus 2018 |

---

## Exercises and prevention

| Topic | Source |
|---|---|
| Football warm-up | FIFA 11+: Soligard T et al.: Comprehensive warm-up programme to prevent injuries in young female footballers. *BMJ* 337 (2008), a2469 |
| Exercise illustrations | movements described for this project, shown by a 3D figure (MakeHuman, CC0) in the rhythm of the exercise – they do not replace individual instruction |
| Workout music | generated on the device (Web Audio), no recordings by third parties; tempo follows the movement |
| Announcements | synthetically spoken clips in every language, made with [Piper](https://github.com/OHF-Voice/piper1-gpl), one voice per language, only voices whose recordings are CC0, CC BY or public domain: German “Thorsten” ([Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice), CC0), English “Cori” (LibriVox, public domain), French “Siwis” (SIWIS database, CC BY 4.0), Spanish “Davefx”, Italian “Paola”, Portuguese “Faber”, Dutch “Alex” ([Open Home Foundation voice datasets](https://github.com/OHF-Voice/voice-datasets), CC0); sources and links in [CREDITS](../../CREDITS.md#voice-clips) |

> Cat-O-Fit serves **documentation and general information for healthy adults**. The sources explain
> where ranges and formulas come from – they do not turn the app into a medical device.
