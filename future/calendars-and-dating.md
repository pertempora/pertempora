# Future work: calendars and dating

Not started: nothing here is specified or implemented. It becomes specification work only when a real need arrives (see *Triggers*).

## Scope

The current ISO calendar profile includes BCE dates and expanded Gregorian years (§5.5). Geologic ages expressed relative to a reference point and other temporal reference systems require their own representation.

1. **Designations in other calendars, with attributed conversion.**
   - Examples: Chinese era names (年號), lunar dates, an in-world fictional calendar.
   - The original wording is kept, and its conversion to the civil calendar is an attributed assertion that may be uncertain or disputed. It is never silently normalised.
2. **"One of a set" positions.**
   - Example: a sexagenary year (甲子) without its cycle, which is one of several possible years.
   - Different from a range: the candidates are discrete.
3. **Regnal and offset dating.**
   - "The 5th year of the Kangxi reign", "three years after the flood".
   - A position defined from another record's boundary. This is related to anchoring a boundary to a record of another kind, which §14.2 leaves open.
4. **Age conventions beyond completed years.**
   - Nominal (East Asian) age, and ages that change at New Year rather than on birthdays.
   - Today `calendarAge` gives completed years only.
5. **Found by the examples:**
   - **In-world calendars with non-Gregorian year lengths.** The fictional-world example maps in-world years one-for-one onto civil years, which breaks when a year has a different length.
   - **A birth range from a stated age at a date** ("aged 34 at the 1871 census"). The historical-reconstruction example computes this by hand.

## Triggers

- Chinese historical Layers (historical data with era-name or sexagenary dating).
- Nominal age in a consumer application.
- A fictional world whose year length matters.
- Genealogy imports that state ages instead of birth dates.

## Where it is referenced

- `SPEC.md` §32, open questions.
- The `examples/` README, and the fictional-world and historical-reconstruction examples.
