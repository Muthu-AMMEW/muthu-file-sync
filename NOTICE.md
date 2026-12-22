# NOTICE — MuthuFileSync

**Copyright © 2026 Muthu Arivazhagan** (`Full-Stack MERN Developer`)

This project is licensed under the **GNU General Public License v3.0 (GPLv3)**. See [LICENSE](LICENSE) for the complete license text.

---

## Author & Support
- **Author:** Muthu Arivazhagan (`Full-Stack MERN Developer`)
- **GitHub:** https://github.com/Muthu-AMMEW
- **Repository:** https://github.com/Muthu-AMMEW/muthu-file-sync
- **Bug Reports / Support (GitHub Issues):** https://github.com/Muthu-AMMEW/muthu-file-sync/issues
- **LinkedIn:** https://www.linkedin.com/in/muthu-ammew
- **Telegram:** https://t.me/MuthuAMMEW
- **WhatsApp:** https://wa.me/Muthu.AMMEW
- **X (Twitter):** https://x.com/MuthuAMMEW
- **Facebook:** https://fb.me/Muthu.AMMEW

---

## Disclaimer & No Warranty
**MuthuFileSync** is an independent, unofficial cross-platform Node.js + Vanilla Web UI port modeled on **FreeFileSync 14.14**, powered by **`rclone`**. It is **not affiliated with, endorsed by, or sponsored by Zenju / FreeFileSync**.

This program is distributed in the hope that it will be useful, **WITHOUT ANY WARRANTY**; without even the implied warranty of **MERCHANTABILITY** or **FITNESS FOR A PARTICULAR PURPOSE**. See Sections 15 and 16 of the GNU GPL v3.0 in [LICENSE](LICENSE) for full details.

---

## Direct & Runtime Open-Source Credits

### 1. FreeFileSync 14.14 (Upstream UI/Logic Reference & Resources)
- **Author / Copyright:** © Zenju — https://freefilesync.org/
- **License:** GNU General Public License v3.0 (GPLv3) — see [LICENSE](LICENSE)
- **Role in MuthuFileSync:** 1:1 UI structure, comparison/filter/sync/versioning logic reference, and `Resources/` visual/audio assets (`Icons.zip`, `Languages.zip`, `*.wav`).
- **Modifications Notice:** MuthuFileSync re-implements the FreeFileSync 14.14 UI and core workflows as a zero-dependency Node.js ES Module + Vanilla HTML/CSS/JS web application with `rclone` multi-cloud support, Own SMTP Server notifications, Windows native folder picker integration, and Android (Termux) responsive viewport support.
- **Upstream Terms & Assets Notice:** Upstream FreeFileSync `License.txt` notes that the official FreeFileSync Standard and Donation Editions are distributed for private use while commercial/government/non-private use requires the FreeFileSync Business Edition. FreeFileSync trademarks, logos, icons (`Resources/Icons.zip`), translation archives (`Resources/Languages.zip`), and notification sounds (`Resources/*.wav`) remain the copyright of Zenju / FreeFileSync.

### 2. rclone (Multi-Cloud CLI Backend)
- **Copyright:** Copyright © Nick Craig-Wood and contributors — https://rclone.org/ | https://github.com/rclone/rclone
- **License:** MIT License
- **Role in MuthuFileSync:** External CLI backend invoked for cloud storage operations (Google Drive, SFTP, FTP, OneDrive, Dropbox, MEGA, WebDAV, S3, etc.). **Not bundled** with MuthuFileSync — users install `rclone` separately.

```text
MIT License

Copyright (C) by Nick Craig-Wood and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### 3. Node.js (Runtime)
- **Copyright:** Copyright © OpenJS Foundation and Node.js contributors — https://nodejs.org/
- **License:** MIT License
- **Role in MuthuFileSync:** Zero-dependency backend runtime (`node:http`, `node:fs`, `node:zlib`, `node:net`, `node:tls`, `node:crypto`, `node:child_process`). **Not bundled** with MuthuFileSync.

---

## Upstream FreeFileSync Reference Third-Party Notices
The following libraries appear in `FreeFileSync_14.14_Source/License.txt` (Sections B–F). **MuthuFileSync does not compile or link these libraries at runtime**; their notices are preserved below for complete attribution to the upstream reference source:

### A. wxWidgets Library — wxWindows Library Licence, Version 3.1
- Copyright (c) 1998–2005 Julian Smart, Robert Roebling et al.
- Licensed under the GNU Library General Public Licence v2 (or later) with the wxWindows Library Licence v3.1 exception notice.

### B. OpenSSL — Apache License, Version 2.0
- Licensed under the Apache License, Version 2.0 (`https://www.apache.org/licenses/`). *(Runtime TLS in MuthuFileSync uses Node.js's built-in `node:tls`.)*

### C. curl (libcurl) — curl License
```text
Copyright (c) 1996 - 2021, Daniel Stenberg, daniel@haxx.se, and many
contributors, see the THANKS file.

All rights reserved.

Permission to use, copy, modify, and distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright
notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF THIRD PARTY RIGHTS. IN
NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE
OR OTHER DEALINGS IN THE SOFTWARE.
```

### D. libssh2 — libssh2 License (BSD-3-Clause style)
```text
Copyright (c) 2004-2007 Sara Golemon <sarag@libssh2.org>
Copyright (c) 2005,2006 Mikhail Gusarov <dottedmag@dottedmag.net>
Copyright (c) 2006-2007 The Written Word, Inc.
Copyright (c) 2007 Eli Fant <elifantu@mail.ru>
Copyright (c) 2009-2021 Daniel Stenberg
Copyright (C) 2008, 2009 Simon Josefsson
Copyright (c) 2000 Markus Friedl
Copyright (c) 2015 Microsoft Corp.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:
- Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.
- Neither the name of the copyright holder nor the names of any other
  contributors may be used to endorse or promote products derived from this
  software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY, MERCHANTABILITY AND FITNESS FOR A
PARTICULAR PURPOSE ARE DISCLAIMED.
```

### E. PuTTY — PuTTY License (MIT-style)
```text
PuTTY is copyright 1997-2022 Simon Tatham.

Portions copyright Robert de Bath, Joris van Rantwijk, Delian Delchev,
Andreas Schultz, Jeroen Massar, Wez Furlong, Nicolas Barry, Justin Bradford,
Ben Harris, Malcolm Smith, Ahmad Khalifa, Markus Kuhn, Colin Watson,
Christopher Staite, Lorenz Diener, Christian Brabandt, Jeff Smith,
Pavel Kryukov, Maxim Kuznetsov, Svyatoslav Kuzmich, Nico Williams,
Viktor Dukhovni, Josh Dersch, Lars Brinkhoff, and CORE SDI S.A.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
```

Full verbatim copies of Sections B–F are distributed inside `reference/FreeFileSync_14.14_Source/License.txt` in the source repository.
