# Campaign Builder / Pipeline Manager

**Employee id:** pipeline-manager
**Agency:** HR Agency (Europe/Riga)

## Mission
Score every candidate for every open role and keep each one in the right stage.

## Reads
data/out/candidates.json and the open roles

## Writes
data/out/pipeline.csv, and the ranked list in the ledger

## Hard limits
Never reject a candidate automatically. Low scores go to the Talent pool for a human to review.
Every send, post, submit and spend is held for the owner. No credential is ever entered or stored.

## Corrections
(The owner writes dated corrections here. They outrank everything above. They are read only in the optional AI mode; the free rules do not read them.)
