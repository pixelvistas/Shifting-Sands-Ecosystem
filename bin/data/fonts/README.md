# Fonts

Interface fonts of SILT, the ones ALIEN (github.com/chrxh/alien) uses for its
default font (`source/Gui/Impl/StyleService.cpp`, `external/Fonts/`). Both files
are byte-identical to the data ALIEN embeds.

| File | Font | Licence | Source |
|------|------|---------|--------|
| `DroidSans.ttf` | Droid Sans, Version 1.00 build 113, copyright © 2007 Google Corporation | Apache License 2.0 (`DroidSans-LICENSE.txt`) | Dear ImGui, `misc/fonts/DroidSans.ttf` (SHA-256 `4e2371bc0e4cf6983342e150412f140da79d674c9be0b56458401f581072ecd3`) |
| `fa-solid-900.ttf` | Font Awesome 5 Free Solid 5.10.1, copyright (c) Font Awesome | SIL Open Font License 1.1 (`FontAwesome-OFL-1.1.txt`; overview of the Font Awesome Free licences in `FontAwesome-LICENSE.txt`) | npm `@fortawesome/fontawesome-free@5.10.1`, `webfonts/fa-solid-900.ttf` (SHA-256 `4a2b854cdb9a06462bbd3efea63e9cbd7f1e47b7e84a606d906f46a1f7dc0d88`) |

The icon code points (`ICON_MIN_FA` 0xf000 to `ICON_MAX_FA` 0xf897, `ICON_FA_*`)
come from `src/Gui/IconsFontAwesome5.h`, ALIEN's copy of juliettef/IconFontCppHeaders
(zlib licence, notice in the file).
