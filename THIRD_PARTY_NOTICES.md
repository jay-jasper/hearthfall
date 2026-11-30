# Third-party notices

## littlecity.io

The ink-and-pencil renderer in `packages/style` is adapted from
[littlecity.io](https://github.com/yaoderek/littlecity.io) at commit
`e834832a0836e1c5fe661a22bccc796d94215280` (2026-11-30).

What was copied, and what changed, is listed in `packages/style/UPSTREAM.md`.
The analytics client, its production environment file, and the analytics
helper were not copied.

```
MIT License

Copyright (c) 2026 Derek Yao and contributors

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

The same text is in `packages/style/LICENSE`.

## three.js

`three` is a dependency of `@hearthfall/style`, used as the WebGL backend the
upstream renderer already targeted (`three` ^0.187.0). Its license is MIT.
