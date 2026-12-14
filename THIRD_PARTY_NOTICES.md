# Third-party notices

## CSSwitch

- Project: [SuperJJ007/CSSwitch](https://github.com/SuperJJ007/CSSwitch)
- Source commit: `4e0af6ba7909dca22f1257b168172ecbe4af4836`
- License: MIT
- Copyright: Copyright (c) 2026 shanjunjie
- Adapted concepts: PKCE loopback login, auth generations, atomic credential updates, model-catalog cache invalidation, and redacted operation states.

DeepTutor's Codex OAuth support draws on the design concepts listed above and
implements them independently against DeepTutor's own settings directory, model
catalog, and provider lifecycle. The MIT license text from that source commit
follows:

```text
MIT License

Copyright (c) 2026 shanjunjie

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Competition edition provenance

### HKUDS / DeepTutor

- Upstream: [HKUDS/DeepTutor](https://github.com/HKUDS/DeepTutor)
- Baseline tag: `v1.5.17`
- Baseline commit: `bd80a4d28a2093347ef080f98ae7cf8e3eee488e`
- License: Apache License 2.0; the repository root `LICENSE` is retained.
- Reused here: agent runtime, sessions, tools and capabilities, question notebook,
  Mastery Path, Book Engine, knowledge center, model configuration and Web shell.

This competition branch is a derivative development branch, not an official
HKUDS release. The November 2026 teaching cleanup removes IM Partners, Co-Writer, Whisper,
and the chemistry skill. Shared teaching infrastructure and legacy data readers
remain; a hidden navigation item alone is not an authorization boundary.

### wy51ai / EduLab

- Upstream: [wy51ai/edulab](https://github.com/wy51ai/edulab)
- Imported snapshot: upstream `master` commit
  `cf0bc1d68b4ea64307f57d7fac64667e6a3148cc`
- License: Apache License 2.0.
- Mounted modules: `edu-analytic-geometry`, `edu-solid-geometry` under `deeptutor/skills/builtin/`.
- Local changes: DeepTutor skill discovery integration, stricter analytic
  geometry data validation, fixed competition fixtures and task prompts that
  require the native generator/self-check path.

The imported commit was verified against the original blob hashes of both
geometry `SKILL.md` files. Later local changes are recorded in this repository's
Git history and must not be attributed to the EduLab maintainers.

### Generated HTML runtime libraries

EduLab's current templates load browser libraries from public CDNs: Tailwind
CSS, KaTeX and Three.js. Their respective upstream licenses and notices remain
applicable. Because those files are fetched at page-open time rather than
bundled into each generated HTML, the current 2D/3D lesson display requires
network access unless the assets are localized in a later delivery task.

### Competition-branch additions

The competition team added the high-school-math request contract, four-part
local similarity-risk evidence, constrained paper preview, structured step
diagnosis, Mastery answer-leak guard, lesson-plan presets and courseware links,
bounded assessment import, deterministic analytics, focused competition UI,
and repeatable synthetic demonstration data. These integrations are local
project work built on the two upstream projects; they are not claims of having
authored the underlying DeepTutor agent framework or EduLab rendering engine.

## Hermes Agent

- Project: [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent)
- Source commit: `7d6db4efb885856078e4d19f804035226df81e0d`
- License: MIT
- Copyright: Copyright (c) 2025 Nous Research
- Adapted concepts: Feishu/Lark device-code bot registration and the WeCom AI
  Bot QR creation flow, including their retry and terminal-error semantics.

DeepTutor implements these protocols with its own async HTTP service, in-memory
session model, partner configuration merge, and Web administration interface.
The MIT license text from that source commit follows:

```text
MIT License

Copyright (c) 2025 Nous Research

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
