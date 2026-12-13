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

## Figures for the staff screens

`app/fonts/PoppinsFigures-Regular.woff2` and `-SemiBold.woff2` are the ten digits of the two Poppins Tabular files and
nothing else (about 1 KB each). `app/layout.tsx` puts them before Poppins on the staff screens, so every column of money
and every count lines up (ADR-044). Made from this folder with `pip install fonttools brotli`:

```sh
for s in Regular SemiBold; do
  pyftsubset PoppinsTabular-$s.ttf --unicodes=U+0030-0039 --layout-features= --flavor=woff2 --output-file=../../../../app/fonts/PoppinsFigures-$s.woff2
done
```

`public/brand/mark-white.png` is `app/icon.png` (the root mark) with its colour set to white, keeping its alpha, for the cards'
deep-purple band.
