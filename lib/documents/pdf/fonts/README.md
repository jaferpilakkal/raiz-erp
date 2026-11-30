# Fonts for the PDFs

- `Poppins-Regular.ttf`, `Poppins-SemiBold.ttf`: Poppins 4.004 (Indian Type Foundry, SIL OFL 1.1, `OFL.txt`).
- `PoppinsTabular-Regular.ttf`, `PoppinsTabular-SemiBold.ttf`: the same files with every digit one width, for
  amounts (Poppins ships no tabular figures, so a column of money did not line up). Only the ten digits changed: each
  takes the widest digit's advance (635 units Regular, 661 SemiBold) with its outline centred; the family is renamed
  "Poppins Tabular". Poppins declares no Reserved Font Name, so a Modified Version under the OFL may be made and
  shipped with the software; the licence stays OFL 1.1.

Made with fontTools (`pip install fonttools`), from this folder:

```python
from fontTools.ttLib import TTFont
for style in ("Regular", "SemiBold"):
    f = TTFont(f"Poppins-{style}.ttf")
    digits = [f.getBestCmap()[ord(c)] for c in "0123456789"]
    hmtx, glyf = f["hmtx"], f["glyf"]
    width = max(hmtx[g][0] for g in digits)
    for g in digits:
        adv, lsb = hmtx[g]
        shift = round((width - adv) / 2)
        glyf[g].coordinates.translate((shift, 0))  # every digit is a simple glyph
        glyf[g].recalcBounds(glyf)
        hmtx[g] = (width, lsb + shift)
    for rec in f["name"].names:
        if rec.nameID in (1, 16):
            rec.string = "Poppins Tabular"
        elif rec.nameID == 4:
            rec.string = f"Poppins Tabular {style}"
        elif rec.nameID == 6:
            rec.string = f"PoppinsTabular-{style}"
    f.save(f"PoppinsTabular-{style}.ttf")
```

`public/brand/mark-white.png` is `app/icon.png` (the root mark) with its colour set to white, keeping its alpha, for the cards'
deep-purple band.
