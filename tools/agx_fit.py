#!/usr/bin/env python3
"""Fit SILT's tone curve to Troy Sobotka's published AgX definition.

Sobotka's AgX (https://github.com/sobotka/AgX, config.ocio) maps scene-linear
BT.709 to the display in three steps:

  1. an inset matrix (MatrixTransform of the "AgX Log (Kraken)" colour space);
  2. a log2 allocation over [-12.47393, +4.026069] stops, giving x in [0, 1];
  3. the 1D curve AgX_Default_Contrast.spi1d (4096 samples over x in [0, 1]),
     whose output is display-encoded for a 2.2-exponent display.

SILT evaluates step 3 in a shader, so it needs a closed form of the curve.
This script downloads the published curve (pinned to one commit; the file is
not stored in SILT's repository), fits it with a polynomial in x of
the given degree with no constant term (so x = 0 maps exactly to 0 and the
black field stays black), and prints the coefficients as GLSL together with
the largest and mean absolute errors of the fit in display code values.

Usage: python3 -I tools/agx_fit.py [degree]   (default 7)
"""
import sys
import urllib.request

import numpy as np

COMMIT = "a66ad4b1e74952531d95634d60fe25de0025462e"
URL = f"https://raw.githubusercontent.com/sobotka/AgX/{COMMIT}/LUTs/AgX_Default_Contrast.spi1d"


def read_spi1d(text):
    """Return (domain_lo, domain_hi, samples) of a one-component .spi1d file."""
    lo, hi = 0.0, 1.0
    values = []
    inside = False
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("From"):
            _, a, b = line.split()
            lo, hi = float(a), float(b)
        elif line == "{":
            inside = True
        elif line == "}":
            inside = False
        elif inside and line:
            values.append(float(line))
    return lo, hi, np.array(values)


def main():
    degree = int(sys.argv[1]) if len(sys.argv) > 1 else 7
    with urllib.request.urlopen(URL) as response:
        lo, hi, y = read_spi1d(response.read().decode("ascii"))
    x = np.linspace(lo, hi, len(y))

    # Least squares on the powers x^1 .. x^degree (no constant term: f(0) = 0).
    basis = np.stack([x ** p for p in range(1, degree + 1)], axis=1)
    coeffs, *_ = np.linalg.lstsq(basis, y, rcond=None)
    fitted = basis @ coeffs
    error = np.abs(fitted - y)

    print(f"// SILT tone curve: degree-{degree} least-squares fit (no constant term) of")
    print(f"// Sobotka's AgX_Default_Contrast.spi1d at commit {COMMIT[:7]} ({len(y)} samples).")
    print(f"// Max |error| {error.max():.5f}, mean {error.mean():.5f} (display code values, 0..1).")
    terms = ", ".join(f"{c:.7g}" for c in coeffs)
    print(f"const float ToneCurve[{degree}] = float[{degree}]({terms});  // x^1 .. x^{degree}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
